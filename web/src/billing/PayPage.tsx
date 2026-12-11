// `/pago`: Paddle's default payment link (`/pago?_ptxn=txn_…`), which Paddle uses in its emails (renewal
// with a new card, invoices). Initializing Paddle.js on this page opens that transaction's checkout.
// Signing in is not needed: Paddle already knows the transaction and its customer.
import { Link, useSearch } from '@tanstack/react-router'
import { useEffect, useRef, useState, type ReactElement } from 'react'
import { useCommonT } from '@/i18n/common'
import { useDocumentLang, useLocale } from '@/i18n/locale'
import { Button, IconAlert, IconCheck, IconExternal, MessageScreen, PoweredBy, Spinner } from '@/ui'
import { useBillingConfig } from './api'
import { eventName, eventTransactionId, loadPaddle, onPaddleEvent, openTransaction, paddleInitialized } from './paddle'

type Status = 'loading' | 'open' | 'done' | 'closed' | 'error'

const linkClass = 'flex h-[52px] items-center justify-center rounded-[14px] text-[15px] font-semibold'

export function PayPage(): ReactElement {
  const t = useCommonT()
  const locale = useLocale()
  useDocumentLang(locale)
  const { _ptxn: txn } = useSearch({ from: '/pago' })
  const config = useBillingConfig()
  const [status, setStatus] = useState<Status>('loading')

  // Events of another transaction (an earlier `_ptxn` on this page) are ignored.
  const txnRef = useRef(txn)
  useEffect(() => {
    txnRef.current = txn
  }, [txn])
  useEffect(
    () =>
      onPaddleEvent((event) => {
        const id = eventTransactionId(event)
        if (id !== null && id !== txnRef.current) return
        const name = eventName(event)
        if (name === 'checkout.loaded') setStatus('open')
        else if (name === 'checkout.completed') setStatus('done')
        else if (name === 'checkout.closed') setStatus((s) => (s === 'done' ? s : 'closed'))
        else if (name === 'checkout.error') setStatus('error')
      }),
    [],
  )

  const billing = config.data
  // The checkout opens by itself only on entering the page or for a new transaction, not when the language
  // changes (another tab can change it after the buyer closed the checkout).
  const localeRef = useRef(locale)
  useEffect(() => {
    localeRef.current = locale
  }, [locale])
  useEffect(() => {
    if (!txn || !billing) return
    setStatus('loading') // a new transaction starts over
    let current = true
    // Back on this page after leaving it (browser history): Paddle.js is already set up and will not open
    // `_ptxn` again by itself, so open the transaction explicitly.
    const lang = localeRef.current
    const open = paddleInitialized() ? openTransaction(billing, txn, lang) : loadPaddle(billing, lang)
    open.catch(() => {
      if (current) setStatus('error')
    })
    return () => {
      current = false
    }
  }, [txn, billing])

  const footer = <PoweredBy label={t('app.poweredBy')} />
  const home = (
    <Link to="/" className={`${linkClass} border border-bd bg-sf text-tx hover:text-tx`}>
      {t('pay.home')}
    </Link>
  )

  if (!txn) {
    return (
      <MessageScreen tone="warn" icon={<IconAlert size={34} strokeWidth={1.8} />} title={t('pay.invalid.title')} footer={footer} actions={home}>
        {t('pay.invalid.text')}
      </MessageScreen>
    )
  }
  if (config.isError || status === 'error' || (billing && !billing.enabled)) {
    return (
      <MessageScreen tone="danger" icon={<IconAlert size={34} strokeWidth={1.8} />} title={t('pay.error.title')} footer={footer} actions={home} live>
        {t('pay.error.text')}
      </MessageScreen>
    )
  }
  if (status === 'done') {
    return (
      <MessageScreen icon={<IconCheck size={34} strokeWidth={2.2} />} title={t('pay.done.title')} footer={footer} actions={home} live>
        {t('pay.done.text')}
      </MessageScreen>
    )
  }
  if (status === 'closed' && billing) {
    return (
      <MessageScreen
        tone="warn"
        icon={<IconAlert size={34} strokeWidth={1.8} />}
        title={t('pay.closed.title')}
        footer={footer}
        live
        actions={
          <>
            <Button
              size="lg"
              block
              icon={<IconExternal size={18} />}
              onClick={() => {
                setStatus('loading')
                openTransaction(billing, txn, locale).catch(() => setStatus('error'))
              }}
            >
              {t('pay.reopen')}
            </Button>
            {home}
          </>
        }
      >
        {t('pay.closed.text')}
      </MessageScreen>
    )
  }
  return (
    <MessageScreen icon={<Spinner size={30} />} title={t('pay.loading.title')} footer={footer} live>
      {t('pay.loading.text')}
    </MessageScreen>
  )
}

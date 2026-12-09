// Tiny typed message lookup. A catalog is a flat object: values are strings or
// functions of one params object (for numbers, names, plurals).
//
//   const es = { hello: 'Hola', left: ({ n }: { n: number }) => (n === 1 ? 'queda 1' : `quedan ${n}`) }
//   const t = createT(es)
//   t('hello')          // 'Hola'
//   t('left', { n: 3 }) // 'quedan 3'

export type Locale = 'es' | 'en'

export const LOCALES: readonly Locale[] = ['es', 'en']

export function isLocale(v: unknown): v is Locale {
  return v === 'es' || v === 'en'
}

export type MessageValue = string | ((params: never) => string)
export type Messages = Record<string, MessageValue>

/** Same keys and same param types as the source catalog (use it to type a translation). */
export type MessagesLike<M extends Messages> = { [K in keyof M]: M[K] }

/** Keys whose value is a plain string (no params). */
export type StringKeys<M extends Messages> = { [K in keyof M]: M[K] extends string ? K : never }[keyof M] & string

type ParamsOf<V> = V extends (params: infer P) => string ? P : never

export type TFunction<M extends Messages> = <K extends keyof M & string>(
  key: K,
  ...args: M[K] extends string ? [] : [params: ParamsOf<M[K]>]
) => string

export function createT<M extends Messages>(messages: M): TFunction<M> {
  const lookup = (key: string, params?: unknown): string => {
    const value: MessageValue | undefined = messages[key]
    if (typeof value === 'function') return (value as (p: unknown) => string)(params)
    return value ?? key
  }
  return lookup as TFunction<M>
}

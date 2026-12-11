// Package jobs runs in-process background jobs. Only the process holding GET_LOCK('<db>:jobs') runs them,
// so a second instance (or a dev server against the same database) stays idle.
//
// Adding a job (phase 2): in a new file of this package, register a factory in init():
//
//	func init() {
//		Register(func(d Deps) Job {
//			return Job{Name: "cleanup", Every: time.Hour, Run: func(ctx context.Context) error { … }}
//		})
//	}
//
// Run on demand (e.g. right after a template change) with Runner.Trigger("name").
package jobs

import (
	"context"
	"database/sql"
	"log/slog"
	"sync"
	"time"

	"dondeturno/internal/alert"
	"dondeturno/internal/config"
	"dondeturno/internal/database"
	"dondeturno/internal/email"
	"dondeturno/internal/sms"
)

// Job is one periodic task.
type Job struct {
	Name string
	// Every is the interval between runs (the first run happens right after the lock is taken).
	Every time.Duration
	Run   func(ctx context.Context) error
}

// Deps are what job factories may use.
type Deps struct {
	Config config.Config
	DB     *sql.DB
	Logger *slog.Logger
	SMS    sms.Sender
	Email  email.Sender
	Alert  alert.Notifier
}

// Factory builds a job from the app's dependencies.
type Factory func(Deps) Job

var (
	regMu     sync.Mutex
	factories []Factory
)

// Register adds a job factory. Call from init().
func Register(f Factory) {
	regMu.Lock()
	defer regMu.Unlock()
	factories = append(factories, f)
}

// Runner owns the jobs lock and the job loops.
type Runner struct {
	deps    Deps
	jobs    []Job
	trigger map[string]chan struct{}
}

// NewRunner builds all registered jobs.
func NewRunner(d Deps) *Runner {
	regMu.Lock()
	defer regMu.Unlock()
	r := &Runner{deps: d, trigger: map[string]chan struct{}{}}
	for _, f := range factories {
		j := f(d)
		r.jobs = append(r.jobs, j)
		r.trigger[j.Name] = make(chan struct{}, 1)
	}
	return r
}

// Jobs lists the registered job names.
func (r *Runner) Jobs() []string {
	var n []string
	for _, j := range r.jobs {
		n = append(n, j.Name)
	}
	return n
}

// Trigger asks a job to run as soon as possible (no-op if this process does not hold the lock).
func (r *Runner) Trigger(name string) {
	if r == nil {
		return
	}
	if ch, ok := r.trigger[name]; ok {
		select {
		case ch <- struct{}{}:
		default:
		}
	}
}

// Run blocks until ctx is done: it waits for the jobs lock, runs the jobs while holding it,
// and re-acquires it if the connection is lost.
func (r *Runner) Run(ctx context.Context) {
	log := r.deps.Logger
	for ctx.Err() == nil {
		lock, err := database.AcquireLock(ctx, r.deps.DB, "jobs", 0)
		if err != nil {
			if err != database.ErrLockBusy && ctx.Err() == nil {
				log.Warn("jobs lock", "err", err)
			}
			sleep(ctx, 30*time.Second)
			continue
		}
		log.Info("jobs lock acquired", "jobs", r.Jobs())
		r.runHolding(ctx, lock)
		lock.Release()
	}
}

func (r *Runner) runHolding(ctx context.Context, lock *database.Lock) {
	jctx, cancel := context.WithCancel(ctx)
	var wg sync.WaitGroup
	for _, j := range r.jobs {
		wg.Add(1)
		go func(j Job) {
			defer wg.Done()
			r.loop(jctx, j)
		}(j)
	}
	t := time.NewTicker(15 * time.Second)
	defer t.Stop()
	for {
		select {
		case <-ctx.Done():
			cancel()
			wg.Wait()
			return
		case <-t.C:
			if !lock.Alive(ctx) {
				r.deps.Logger.Warn("jobs lock lost, stopping jobs")
				cancel()
				wg.Wait()
				return
			}
		}
	}
}

func (r *Runner) loop(ctx context.Context, j Job) {
	every := j.Every
	if every <= 0 {
		every = time.Hour
	}
	t := time.NewTicker(every)
	defer t.Stop()
	for {
		r.runOne(ctx, j)
		select {
		case <-ctx.Done():
			return
		case <-t.C:
		case <-r.trigger[j.Name]:
		}
	}
}

func (r *Runner) runOne(ctx context.Context, j Job) {
	defer func() {
		if p := recover(); p != nil {
			r.deps.Logger.Error("job panic", "job", j.Name, "panic", p)
			if r.deps.Alert != nil {
				r.deps.Alert.Alert(ctx, "job "+j.Name+" panicked")
			}
		}
	}()
	if err := j.Run(ctx); err != nil && ctx.Err() == nil {
		r.deps.Logger.Error("job failed", "job", j.Name, "err", err)
		if r.deps.Alert != nil {
			r.deps.Alert.Alert(ctx, "job "+j.Name+" failed: "+err.Error())
		}
	}
}

func sleep(ctx context.Context, d time.Duration) {
	t := time.NewTimer(d)
	defer t.Stop()
	select {
	case <-ctx.Done():
	case <-t.C:
	}
}

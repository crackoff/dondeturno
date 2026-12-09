package database_test

import (
	"context"
	"fmt"
	"testing"
	"time"

	"github.com/go-sql-driver/mysql"

	"dondeturno/internal/database"
	"dondeturno/internal/testdb"
)

func TestLockAndSchema(t *testing.T) {
	db := testdb.New(t)
	ctx := context.Background()
	l1, err := database.AcquireLock(ctx, db, "jobs", 0)
	if err != nil {
		t.Fatal(err)
	}
	if !l1.Alive(ctx) {
		t.Fatal("lock not alive")
	}
	if _, err := database.AcquireLock(ctx, db, "jobs", 0); err != database.ErrLockBusy {
		t.Fatalf("second lock: %v", err)
	}
	name, _ := database.LockName(ctx, db, "jobs")
	if len(name) < 20 || name[:16] != "dondeturno_test_" {
		t.Fatalf("lock name not namespaced: %q", name)
	}
	l1.Release()
	l2, err := database.AcquireLock(ctx, db, "jobs", time.Second)
	if err != nil {
		t.Fatal(err)
	}
	l2.Release()

	done, err := database.MigrationsDone(ctx, db)
	if err != nil || !done {
		t.Fatalf("migrations done=%v err=%v", done, err)
	}
	var tz string
	if err := db.QueryRow("SELECT @@session.time_zone").Scan(&tz); err != nil || tz != "+00:00" {
		t.Fatalf("time_zone %q %v", tz, err)
	}
}

// The schema backstops from §6.2/§7: composite tenant FKs and one live booking per membership and session.
func TestSchemaConstraints(t *testing.T) {
	db := testdb.New(t)
	mustExec := func(q string, args ...any) int64 {
		t.Helper()
		r, err := db.Exec(q, args...)
		if err != nil {
			t.Fatalf("%s: %v", q, err)
		}
		id, _ := r.LastInsertId()
		return id
	}
	mustFail := func(q string, args ...any) {
		t.Helper()
		if _, err := db.Exec(q, args...); err == nil {
			t.Fatalf("expected failure: %s", q)
		}
	}
	gA := mustExec("INSERT INTO gyms (slug,name,country,timezone) VALUES ('a','A','UY','America/Montevideo')")
	gB := mustExec("INSERT INTO gyms (slug,name,country,timezone) VALUES ('b','B','AR','America/Argentina/Buenos_Aires')")
	mustFail("INSERT INTO gyms (slug,name,country,timezone) VALUES ('c','C','US','UTC')")
	u := mustExec("INSERT INTO users (phone_e164) VALUES ('+59899000001')")
	mA := mustExec("INSERT INTO memberships (gym_id,user_id,role,full_name) VALUES (?,?, 'student','X')", gA, u)
	mustFail("INSERT INTO memberships (gym_id,user_id,role,full_name) VALUES (?,?, 'student','X')", gA, u)
	actA := mustExec("INSERT INTO activities (gym_id,name,color,default_duration_min,default_capacity) VALUES (?, 'SUP','#46A758',120,8)", gA)
	schA := mustExec("INSERT INTO schedules (gym_id,name,valid_from,valid_to) VALUES (?, 'S','2026-12-01','2027-03-31')", gA)
	schB := mustExec("INSERT INTO schedules (gym_id,name,valid_from,valid_to) VALUES (?, 'S','2026-12-01','2027-03-31')", gB)
	mustFail("INSERT INTO schedules (gym_id,name,valid_from,valid_to) VALUES (?, 'bad','2027-01-01','2026-01-01')", gA)

	// A session of gym B cannot use gym A's activity; access of gym A cannot point at gym B's schedule.
	mustFail("INSERT INTO sessions (gym_id,schedule_id,activity_id,starts_at,ends_at,capacity) VALUES (?,?,?, '2026-12-08 11:00','2026-12-08 13:00',8)", gB, schB, actA)
	mustFail("INSERT INTO schedule_access (gym_id,schedule_id,membership_id) VALUES (?,?,?)", gA, schB, mA)
	mustExec("INSERT INTO schedule_access (gym_id,schedule_id,membership_id) VALUES (?,?,?)", gA, schA, mA)

	s := mustExec("INSERT INTO sessions (gym_id,schedule_id,activity_id,starts_at,ends_at,capacity) VALUES (?,?,?, '2026-12-08 11:00','2026-12-08 13:00',8)", gA, schA, actA)
	ins := "INSERT INTO bookings (gym_id,session_id,membership_id,user_id,starts_at,ends_at) VALUES (?,?,?,?, '2026-12-08 11:00','2026-12-08 13:00')"
	b1 := mustExec(ins, gA, s, mA, u)
	mustFail(ins, gA, s, mA, u)   // double booking
	mustFail(ins, gB, s, mA, u)   // booking in another gym's session
	mustFail(ins, gA, s, mA, u+1) // user must match the membership
	mustExec("UPDATE bookings SET status='cancelled' WHERE id=?", b1)
	mustExec(ins, gA, s, mA, u) // cancelled rows never collide
	mustExec("UPDATE bookings SET status='cancelled' WHERE session_id=? AND status='booked'", s)
	mustExec(ins, gA, s, mA, u)
}

func TestRetryDeadlock(t *testing.T) {
	ctx := context.Background()
	deadlock := fmt.Errorf("insert: %w", &mysql.MySQLError{Number: 1213, Message: "Deadlock found"})
	calls := 0
	err := database.RetryDeadlock(ctx, func() error {
		calls++
		if calls < 3 {
			return deadlock
		}
		return nil
	})
	if err != nil || calls != 3 {
		t.Fatalf("recovering deadlock: err %v after %d calls", err, calls)
	}
	calls = 0
	if err := database.RetryDeadlock(ctx, func() error { calls++; return deadlock }); !database.IsDeadlock(err) || calls != 4 {
		t.Fatalf("lasting deadlock: err %v after %d calls", err, calls)
	}
	calls = 0
	other := &mysql.MySQLError{Number: 1062, Message: "Duplicate entry"}
	if err := database.RetryDeadlock(ctx, func() error { calls++; return other }); err != other || calls != 1 {
		t.Fatalf("other error: err %v after %d calls", err, calls)
	}
}

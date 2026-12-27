import {
  CLOCK_PRESETS,
  MonotonicClockEngine,
  formatDurationMs,
} from '../MonotonicClockEngine';

describe('MonotonicClockEngine', () => {
  it('handles Fischer increment with max_time cap', () => {
    let now = 1000;
    const clock = new MonotonicClockEngine(
      {
        system: 'fischer',
        speed: 'blitz',
        initial_time: 30,
        time_increment: 10,
        max_time: 35,
      },
      'black',
      () => now,
    );

    clock.start();
    now += 2000; // Black spends 2s -> 28s left; +10s capped at 35s
    const snap = clock.onMoveCompleted('black');
    expect(snap.black.mainTimeMs).toBe(35_000);
    expect(snap.activeColor).toBe('white');
  });

  it('handles Japanese Byo-Yomi main time, period depletion, and period reset on move', () => {
    let now = 0;
    const clock = new MonotonicClockEngine(
      {
        system: 'byoyomi',
        speed: 'live',
        main_time: 10,
        period_time: 5,
        periods: 3,
      },
      'black',
      () => now,
    );

    clock.start();
    now += 13_000; // uses 10s main + 3s of period 1
    let snap = clock.tick();
    expect(snap.black.mainTimeMs).toBe(0);
    expect(snap.black.periodsLeft).toBe(3);
    expect(snap.black.periodTimeMs).toBe(2000);

    // Move made in time -> resets current period back to 5s!
    snap = clock.onMoveCompleted('black');
    expect(snap.black.periodsLeft).toBe(3);
    expect(snap.black.periodTimeMs).toBe(5000);

    // White burns all main time + all 3 periods -> expires
    now += 10_000 + 15_000;
    snap = clock.tick();
    expect(snap.white.expired).toBe(true);
    expect(clock.getTimedOutColor()).toBe('white');
  });

  it('handles Canadian overtime stone countdown and block reload', () => {
    let now = 0;
    const clock = new MonotonicClockEngine(
      {
        system: 'canadian',
        speed: 'live',
        main_time: 0,
        period_time: 60,
        stones_per_period: 2,
      },
      'black',
      () => now,
    );

    clock.start();
    now += 10_000;
    let snap = clock.onMoveCompleted('black');
    expect(snap.black.movesLeft).toBe(1);
    expect(snap.black.blockTimeMs).toBe(50_000);

    clock.onMoveCompleted('white');
    now += 5_000;
    snap = clock.onMoveCompleted('black');
    // 2nd stone played -> reloads block back to 2 stones / 60s
    expect(snap.black.movesLeft).toBe(2);
    expect(snap.black.blockTimeMs).toBe(60_000);
  });

  it('handles Simple, Absolute, None, and pause/resume accurately', () => {
    let now = 0;
    const simple = new MonotonicClockEngine(
      { system: 'simple', speed: 'live', per_move: 15 },
      'black',
      () => now,
    );
    simple.start();
    now += 10_000;
    simple.pause();
    now += 50_000; // paused time must not count
    simple.resume();
    const afterMove = simple.onMoveCompleted('black');
    expect(afterMove.black.mainTimeMs).toBe(15_000);

    const noneClock = new MonotonicClockEngine(CLOCK_PRESETS.none, 'black', () => now);
    noneClock.start();
    now += 999_999;
    expect(noneClock.tick().black.expired).toBe(false);
    expect(formatDurationMs(Number.POSITIVE_INFINITY)).toBe('∞');
    expect(formatDurationMs(95_000)).toBe('01:35');
    expect(formatDurationMs(90_000_000)).toBe('1d 1h');
  });

  it('syncs authoritatively from OGS JGOFPlayerClock', () => {
    const clock = new MonotonicClockEngine(CLOCK_PRESETS.live_byoyomi, 'black', () => 0);
    const snap = clock.syncFromOgsClock(
      'white',
      { main_time: 120_000, periods_left: 5, period_time_left: 30_000 },
      { main_time: 0, periods_left: 2, period_time_left: 18_000 },
      false,
    );
    expect(snap.activeColor).toBe('white');
    expect(snap.black.mainTimeMs).toBe(120_000);
    expect(snap.white.periodsLeft).toBe(2);
    expect(snap.white.periodTimeMs).toBe(18_000);

    // Absolute clock expiry + hours formatting + Canadian expiry
    let t = 0;
    const abs = new MonotonicClockEngine(
      { system: 'absolute', speed: 'live', total_time: 5 },
      'black',
      () => t,
    );
    abs.start();
    t += 6000;
    expect(abs.tick().black.expired).toBe(true);
    expect(abs.getTimedOutColor()).toBe('black');

    const can = new MonotonicClockEngine(
      {
        system: 'canadian',
        speed: 'live',
        main_time: 5,
        period_time: 10,
        stones_per_period: 5,
      },
      'black',
      () => t,
    );
    can.start();
    t += 20_000;
    expect(can.tick().black.expired).toBe(true);
    expect(can.syncFromOgsClock('black', { main_time: 0, block_time_left: 0 }, { main_time: 1000, block_time_left: 1000 }, false).black.expired).toBe(true);

    expect(formatDurationMs(3_665_000)).toBe('1:01:05');
  });

  it('parses real OGS wire GameClock payloads (seconds + elapsed time since last_move)', () => {
    const clock = new MonotonicClockEngine(CLOCK_PRESETS.live_byoyomi, 'black', () => 0);
    const snap = clock.syncFromOgsWireClock(
      {
        black_player_id: 100,
        white_player_id: 200,
        current_player: 100,
        last_move: 1_000_000,
        now: 1_005_000, // 5s elapsed since last move
        black_time: { thinking_time: 600, periods: 5, period_time: 30 },
        white_time: { thinking_time: 580, periods: 5, period_time: 30 },
      },
      100,
      0,
    );

    expect(snap.paused).toBe(false);
    expect(snap.activeColor).toBe('black');
    expect(snap.black.mainTimeMs).toBe(595_000); // 600s - 5s elapsed
    expect(snap.white.mainTimeMs).toBe(580_000);
    expect(snap.black.periodsLeft).toBe(5);
    expect(snap.black.periodTimeMs).toBe(30_000);

    // Simple clock (plain numeric seconds) + paused state
    const simpleClock = new MonotonicClockEngine(
      { system: 'simple', speed: 'live', per_move: 30 },
      'black',
      () => 0,
    );
    const simpleSnap = simpleClock.syncFromOgsWireClock({
      black_player_id: 1,
      current_player: 2,
      black_time: 20,
      white_time: 15,
      pause: { paused: true },
    });
    expect(simpleSnap.paused).toBe(true);
    expect(simpleSnap.activeColor).toBe('white');
    expect(simpleSnap.black.mainTimeMs).toBe(20_000);
    expect(simpleSnap.white.mainTimeMs).toBe(15_000);

    // Canadian wire clock (seconds)
    const canClock = new MonotonicClockEngine(CLOCK_PRESETS.live_canadian, 'black', () => 0);
    const canSnap = canClock.syncFromOgsWireClock({
      black_player_id: 1,
      current_player: 1,
      black_time: { thinking_time: 0, moves_left: 12, block_time: 120 },
      white_time: { thinking_time: 100, moves_left: 25, block_time: 300 },
    });
    expect(canSnap.black.movesLeft).toBe(12);
    expect(canSnap.black.blockTimeMs).toBe(120_000);
  });
});

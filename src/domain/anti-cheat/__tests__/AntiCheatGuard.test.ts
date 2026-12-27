import {
  LiveFocusTracker,
  buildHashChainedMove,
  computeGenesisHash,
  evaluateFairPlayCapabilities,
  getOgsReportModerationUrl,
  verifyHashChainedMove,
} from '../AntiCheatGuard';

describe('AntiCheatGuard', () => {
  it('locks analysis & score estimation during active ranked or disableAnalysis OGS games and P2P', () => {
    const rankedActive = evaluateFairPlayCapabilities({
      source: 'ogs',
      phase: 'play',
      ranked: true,
      disableAnalysis: false,
    });
    expect(rankedActive.canExploreVariations).toBe(false);
    expect(rankedActive.canEstimateScore).toBe(false);
    expect(rankedActive.lockReasonKey).toBe('game.analysisLocked');

    const unrankedDisabled = evaluateFairPlayCapabilities({
      source: 'ogs',
      phase: 'play',
      ranked: false,
      disableAnalysis: true,
    });
    expect(unrankedDisabled.canExploreVariations).toBe(false);

    const p2pActive = evaluateFairPlayCapabilities({
      source: 'p2p',
      phase: 'play',
      ranked: false,
      disableAnalysis: false,
    });
    expect(p2pActive.canExploreVariations).toBe(false);

    const localAllowed = evaluateFairPlayCapabilities({
      source: 'local',
      phase: 'play',
      ranked: false,
      disableAnalysis: false,
    });
    expect(localAllowed.canExploreVariations).toBe(true);
    expect(localAllowed.lockReasonKey).toBeNull();

    const finishedRanked = evaluateFairPlayCapabilities({
      source: 'ogs',
      phase: 'finished',
      ranked: true,
      disableAnalysis: true,
    });
    expect(finishedRanked.canExploreVariations).toBe(true);
    expect(finishedRanked.lockReasonKey).toBeNull();
    expect(getOgsReportModerationUrl(12345)).toContain('/game/12345');
  });

  it('validates legitimate SHA-256 hash-chained P2P moves and rejects tampered packets', async () => {
    const genesis = await computeGenesisHash('9x9|japanese|komi:6.5');
    const canonicalAfter = '9x9|japanese|white|1|0:0|000100';

    const payload = await buildHashChainedMove({
      seq: 1,
      x: 2,
      y: 2,
      isPass: false,
      prevHash: genesis,
      canonicalStateAfterMove: canonicalAfter,
      clientElapsedMs: 1200,
    });

    const valid = await verifyHashChainedMove({
      incoming: payload,
      expectedSeq: 1,
      expectedPrevHash: genesis,
      localCanonicalStateAfterMove: canonicalAfter,
    });
    expect(valid.valid).toBe(true);

    const badPrev = await verifyHashChainedMove({
      incoming: { ...payload, prevHash: 'wrong-prev' },
      expectedSeq: 1,
      expectedPrevHash: genesis,
      localCanonicalStateAfterMove: canonicalAfter,
    });
    expect(badPrev.reason).toBe('prev_hash_mismatch');

    const negativeClock = await verifyHashChainedMove({
      incoming: { ...payload, clientElapsedMs: -50 },
      expectedSeq: 1,
      expectedPrevHash: genesis,
      localCanonicalStateAfterMove: canonicalAfter,
    });
    expect(negativeClock.reason).toBe('negative_elapsed_time');

    const tamperedBoard = await verifyHashChainedMove({
      incoming: payload,
      expectedSeq: 1,
      expectedPrevHash: genesis,
      localCanonicalStateAfterMove: '9x9|japanese|white|1|0:0|000200',
    });
    expect(tamperedBoard.valid).toBe(false);
    expect(tamperedBoard.reason).toBe('board_state_divergence');

    const badSeq = await verifyHashChainedMove({
      incoming: { ...payload, seq: 2 },
      expectedSeq: 1,
      expectedPrevHash: genesis,
      localCanonicalStateAfterMove: canonicalAfter,
    });
    expect(badSeq.valid).toBe(false);
    expect(badSeq.reason).toBe('sequence_mismatch');

    const tamperedEntryHash = await verifyHashChainedMove({
      incoming: { ...payload, entryHash: '0000deadbeef' },
      expectedSeq: 1,
      expectedPrevHash: genesis,
      localCanonicalStateAfterMove: canonicalAfter,
    });
    expect(tamperedEntryHash.valid).toBe(false);
    expect(tamperedEntryHash.reason).toBe('entry_hash_mismatch');
  });

  it('tracks AppState background switches only in live/blitz P2P games', () => {
    const liveTracker = new LiveFocusTracker(true);
    liveTracker.onAppStateChange('background', 1000);
    expect(liveTracker.getSummary().currentlyAway).toBe(true);
    liveTracker.onAppStateChange('active', 6000);
    expect(liveTracker.getSummary()).toEqual({
      leaveCount: 1,
      totalAwayMs: 5000,
      currentlyAway: false,
    });

    const correspondenceTracker = new LiveFocusTracker(false);
    correspondenceTracker.onAppStateChange('background', 1000);
    correspondenceTracker.onAppStateChange('active', 9000);
    expect(correspondenceTracker.getSummary()).toEqual({
      leaveCount: 0,
      totalAwayMs: 0,
      currentlyAway: false,
    });
  });
});

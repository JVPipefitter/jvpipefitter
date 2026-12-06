window.__skt = { CAL, CLUST, ALIGN, S, T, SKY, SNS, MAP, DATA, GS, SAT, PASSES, LL, EPH, OBS, SEL, fps: 0,
  fn: { alignNow, startAlign, nowItems, resyncCompass, resetAlign, sensorReset, reacquireHeading, computeClusters, setTarget, sensorStatus, openNow, openCal, selENU, simNow, setSim, setLive, gmst, sunAlt, sunVec, eqToEnu, enuToAzAlt, matFromEuler, basisFromDeviceMatrix, basisFromAzAlt, onOrient, showTab, projectSats, stepSats, satExact, lookAt, findPasses, detectTrains, computeAllPasses, precessVec, precessionAngles, updatePrecession, selectSat, setSkyMode, satMagnitude, setObserver, declination, refreshData, bvColor },
  get STARLINK() { return STARLINK; }, get PRIO() { return PRIO; }, get starPos() { return starPos; }, SD };
(function boot() {
  try { bootUI(); } catch (e) { console.error('bootUI failed', e); throw e; }
  initData().catch(e => { console.error('initData', e); });
})();

import {PET_IDLE_ACTIONS,PET_LISTEN_ACTIONS,PET_GESTURE_FRAMES,petGestureArt,choosePetAction,petWalkPhase} from './companion-actions.js?pet-state-v1';
import {MAIL_DELIVERY_EVENT, MAIL_DELIVERY_TIMING, createMailDelivery} from '../mailbox/feedback.js?mail-delivery-v1';
import { store } from './store.js';
import { GIFTS, MAX_AFFECTION, growthProgress } from './pet-growth.js';
import { clampPetPoint, petPoint, petRatios, isPetDrag, menuPoint, petOverlaps, planPetWalk, shouldYieldPet } from './companion-geometry.js?lobby-v2';
import { createDailyLife, createDailyPoseSequence, dailyAllowed, dailyLine, WALK_FRAMES, DAILY_DURATIONS, DAILY_POSE_FRAMES } from './companion-life.js?pet-theater-v1';

import { createPetMusic } from './pet-music.js?pet-theater-v1';
import { MUSIC_STATE_EVENT } from './music-feedback.js?music-friend-v1';

import { createPetTheater, petTheaterPlay, PET_THEATER_FRAMES, PET_THEATER_DURATIONS } from './pet-theater.js?pet-theater-v1';

import { pixelPetArt as art } from './pixel-pet-art.js';

/** Viewport companion. Autonomous routines never change saved position or pet stats. */
export function initCompanion({ onCare, onManage }) {
  const $ = (id) => document.getElementById(id);
  const root = $('desktop-pet');
  root.hidden = false;
  const touch = $('pet-touch');
  const menu = $('desktop-pet-menu');
  const bubble = $('pet-speech');
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  let preferences = store.get().settings.companion;
  let pet = store.get().pet;
  let point = { left: 0, top: 0 };
  let drag = null;
  let suppressClick = false;
  let opened = false;
  let poseTimer = null;
  let giftTimer = null;
  let careUntil = 0;
  let bubbleTimer = null;
  let currentPose = 'idle';
  let queuedLayout = null;
  let walkFrame = null;
  let walking = null;
  let routine = null;
  let deliveryCue = null;
  let deliveryUntil = 0;
  const mailEnvelope = $('pet-mail-envelope');
  if (mailEnvelope) mailEnvelope.hidden = true;
  let musicCompanion = null;
  let musicBubble = false;
  let pageAway = false;
  let lastInteraction = performance.now();
  let busyUntil = 0;
  let gameHovered = false;
  let heldPointer = null;
  let quietTimer = null;
  let hovered = false;
  let nextCelebrationAt = 0;
  let windowFocused = document.hasFocus();
  let previewIndex = 0;
  let lastVisualAction = null;
  let lastPointer = null;
  const theater = createPetTheater();
  const theaterAuto = $('pet-theater-auto');
  const theaterScene = $('pet-theater-scene');
  const poseSequence = createDailyPoseSequence({setPose, frames:{...DAILY_POSE_FRAMES, ...PET_THEATER_FRAMES}});
  function refreshTheater() {
    const current = theater.current();
    $('pet-theater-status').textContent = current ? `北京时间 · ${current.play.period}（${current.play.hours}）· ${theaterAuto.checked ? '偶尔上演' : '自动小剧场已关闭'}。` : '北京时间暂不可用，仍可手动预览。';
  }
  function ambientLine(kind) { return petTheaterPlay(kind)?.line ?? dailyLine(kind); }
  function chooseAmbient(state, {music=false,lastAction=null}={}) {
    refreshTheater();
    return theater.pick(state,{enabled:theaterAuto.checked,lastAction}) ?? choosePetAction(state,Math.random,{music,lastAction});
  }
  const game = $('arcade-player');
  const lobby = $('arcade');
  const inArcade = target => game.contains(target) || lobby.contains(target);
  const inDoodle = target => !!target?.closest?.('#pixel-doodle, #pixel-stickers, #sticker-layer, #sticker-dock');
  const inWorkspace = target => inArcade(target) || inDoodle(target) || !!target?.closest?.('#rabbit-mailbox, #pixel-aquarium, #sharing-corner');
  const warmed=new Set();
  function warmPose(pose){if(warmed.has(pose))return;warmed.add(pose);const image=new Image();image.src=petGestureArt(pose)??art(pose);}
  function warmAction(kind){for(const [,pose] of PET_THEATER_FRAMES[kind]??PET_GESTURE_FRAMES[kind]??[])warmPose(pose);if(kind==='walk')for(const pose of WALK_FRAMES)warmPose(pose);}
  warmPose(pet.sleeping?'sleep':'idle');

  function viewport() {
    const visual = window.visualViewport;
    return {
      width: Math.min(document.documentElement.clientWidth, visual?.width ?? window.innerWidth),
      height: visual?.height ?? window.innerHeight,
      offsetLeft: visual?.offsetLeft ?? 0, offsetTop: visual?.offsetTop ?? 0,
    };
  }
  function dimensions() { return { width: root.offsetWidth, height: root.offsetHeight }; }
  function obstacles() {
    const screen = viewport();
    return [...document.querySelectorAll('#arcade, #arcade-player, #pixel-doodle #doodle-panel, #rabbit-mailbox #mail-panel, #pixel-aquarium #aqua-panel, #pixel-doodle canvas, #pixel-stickers, #sticker-layer[data-editing="true"] .pixel-sticker, #sticker-dock, .site-header, #site-sections, #music-panel, main button, main a, main input, main select, main textarea, .site-footer a')]
      .filter((el) => (el === game || el === lobby || !inArcade(el)) && el.getClientRects().length)
      .map((el) => { const r = el.getBoundingClientRect(); return { left: r.left - screen.offsetLeft, top: r.top - screen.offsetTop, width: r.width, height: r.height }; })
      .filter((r) => r.top < screen.height && r.top + r.height > 0);
  }
  function walkPlan() { return planPetWalk(point, viewport(), dimensions(), obstacles(), Math.random() < .5 ? -1 : 1); }
  function context() {
    const active = document.activeElement;
    return {
      ...preferences,
      hidden: document.hidden || !windowFocused || pageAway,
      sleeping: pet.sleeping,
      // Fresh read-only snapshot: intentional care changes the next draw, never the save.
      petState: { fullness: pet.fullness, mood: pet.mood, energy: pet.energy, cleanliness: pet.cleanliness },
      reducedMotion: reducedMotion.matches,
      dragging: !!drag,
      menuOpen: opened || !!document.querySelector('dialog[open]'),
      gameBusy: gameHovered || heldPointer !== null || performance.now() < busyUntil || (inWorkspace(active) && active.matches(':focus-visible')),
      typing: active?.matches('input, textarea, select, [contenteditable="true"]'),
      hovered,
      focused: root.contains(active) && active.matches(':focus-visible'),
      pointerDown: heldPointer !== null,
      careActive: performance.now() < careUntil,
      idleMs: performance.now() - lastInteraction,
      canWalk: !!walkPlan(),
      toy: pet.growth.equipped.toy,
      gameView: !game.hidden,
      yielding: root.classList.contains('is-yielding'),
      dailyActive: !!routine?.activity(),
      speechActive: !bubble.hidden && !musicBubble,
    };
  }
  function placeMenu() {
    if (!opened) return;
    const screen = viewport();
    menu.style.maxHeight = `${Math.max(60, screen.height - 24)}px`;
    // CSS vw includes a desktop scrollbar; clamp to the usable visual viewport too.
    menu.style.maxWidth = `${Math.max(0, screen.width - 24)}px`;
    const p = menuPoint({ ...point, ...dimensions() }, { width: menu.offsetWidth, height: menu.offsetHeight }, screen);
    menu.style.left = `${p.left + screen.offsetLeft}px`;
    menu.style.top = `${p.top + screen.offsetTop}px`;
  }
  function paintPoint(next) {
    const screen = viewport();
    point = clampPetPoint(next, screen, dimensions());
    root.style.left = `${point.left + screen.offsetLeft}px`;
    root.style.top = `${point.top + screen.offsetTop}px`;
    const bubbleWidth = Math.min(224, screen.width - 24);
    bubble.style.width = `${bubbleWidth}px`;
    bubble.style.left = `${Math.max(12 - point.left, Math.min(dimensions().width / 2 - bubbleWidth / 2, screen.width - 12 - point.left - bubbleWidth))}px`;
    root.classList.toggle('bubble-below', point.top < 90);
    placeMenu();
  }
  function setPose(pose) {
    if (pose === currentPose) return;
    currentPose = pose;
    warmPose(pose);
    root.dataset.pose = pose;
    $('desktop-pet-image').src = petGestureArt(pose)??art(pose);
  }
  function stopDaily() {
    poseSequence.cancel();
    $('pet-play-sparkles').hidden = true;
    if (walkFrame !== null) cancelAnimationFrame(walkFrame);
    walkFrame = null; walking = null;
    root.dataset.behavior = 'idle';
    theaterScene.hidden = true;
    delete root.dataset.theater;
    delete root.dataset.direction;
    delete root.dataset.gesture;delete root.dataset.peekDirection;
    if (!drag && performance.now() >= careUntil) setPose(pet.sleeping ? 'sleep' : 'idle');
  }
  function clearGiftEffect() {
    clearTimeout(giftTimer);
    giftTimer = null;
    root.classList.remove('is-playing-gift', 'is-gift-reacting');
  }
  function giftEffect(kind) {
    clearTimeout(giftTimer);
    root.classList.add(kind);
    giftTimer = setTimeout(clearGiftEffect, 2200);
  }
  function interact(delay = 6000) {
    deliveryCue?.cancel();
    clearGiftEffect();
    musicCompanion?.interrupt(Math.min(delay, 4000));
    lastInteraction = performance.now();
    routine?.interrupt(delay);
  }
  function syncRoutine() {
    refreshTheater();
    deliveryCue?.sync();
    if (document.hidden || !windowFocused || preferences.minimized || pet.sleeping || reducedMotion.matches || !game.hidden || pageAway) routine?.pause();
    else routine?.start();
    musicCompanion?.sync();
  }
  function layout() {
    queuedLayout = null;
    const next = petPoint(preferences, viewport(), dimensions());
    if (drag || next.left !== point.left || next.top !== point.top) routine?.interrupt();
    if (drag) {
      const pointerId = drag.pointerId;
      drag = null;
      root.classList.remove('is-dragging');
      if (touch.hasPointerCapture(pointerId)) touch.releasePointerCapture(pointerId);
      setPose(pet.sleeping ? 'sleep' : 'idle');
    }
    paintPoint(next);
    updateYield();
  }
  function queueLayout() {
    if (queuedLayout !== null) cancelAnimationFrame(queuedLayout);
    queuedLayout = requestAnimationFrame(layout);
  }
  function closeMenu(returnFocus = false) {
    opened = false;
    menu.hidden = true;
    touch.setAttribute('aria-expanded', 'false');
    $('desktop-pet-name').setAttribute('aria-expanded', 'false');
    if (returnFocus && !preferences.minimized) touch.focus({ preventScroll: true });
    updateYield();
  }
  function openMenu() {
    if (preferences.minimized) return;
    interact();
    root.classList.remove('is-yielding');
    opened = true;
    menu.hidden = false;
    bubble.hidden = true;
    touch.setAttribute('aria-expanded', 'true');
    $('desktop-pet-name').setAttribute('aria-expanded', 'true');
    placeMenu();
    $('desktop-pet-close').focus({ preventScroll: true });
    musicCompanion?.sync();
  }
  function patchPreferences(patch) {
    store.update((save) => { Object.assign(save.settings.companion, patch); }, 'pet-preferences');
  }
  function summon() { patchPreferences({ minimized: false }); openMenu(); }
  function say(message, pose = null, { ambient = false, music = false } = {}) {
    if (!ambient) interact();
    clearTimeout(bubbleTimer);
    musicBubble = music;
    bubble.textContent = message;
    $('desktop-pet-message').textContent = message;
    bubble.hidden = opened || preferences.minimized || (ambient && !preferences.chatter);
    paintPoint(point);
    bubbleTimer = setTimeout(() => { bubble.hidden = true; musicBubble = false; musicCompanion?.sync(); }, 6000);
    if (pose) {
      clearTimeout(poseTimer);
      const duration = pose === 'wash' || pose === 'feed' ? 3500 : 2200;
      careUntil = performance.now() + duration;
      setPose(pet.sleeping ? 'sleep' : pose);
      musicCompanion?.sync();
      if (!pet.sleeping && pet.growth.equipped.reaction === 'hearts') giftEffect('is-gift-reacting');
      poseTimer = setTimeout(() => {
        poseTimer = null; careUntil = 0;
        if (!drag && !routine?.activity()) setPose(pet.sleeping ? 'sleep' : 'idle');
        musicCompanion?.sync();
      }, duration);
    }
  }
  function greet() {
    if (!preferences.chatter) return;
    say(pet.sleeping ? '我在安心打盹，不用担心。' : `${pet.name}：${dailyLine('hello')}`, null, { ambient: true });
  }
  function playGift() {
    const key = pet.growth.equipped.toy;
    if (!key) { say('先在亲密收藏里摆出一件小玩具，再来玩吧。'); return; }
    if (pet.sleeping) { say('小兔在安心睡觉，醒来再一起玩小玩具吧。'); return; }
    if (preferences.minimized) patchPreferences({ minimized: false });
    if (opened) closeMenu(true);
    say(key === 'yarn' ? '推一推，再滚回来。这个毛线球，我们一起玩！' : '抱住软软的胡萝卜！这一次是玩具，不是午饭。', 'happy');
    giftEffect('is-playing-gift');
  }
  function previewReaction() {
    if (pet.growth.equipped.reaction !== 'hearts') return;
    if (pet.sleeping) { say('先让它睡饱，爱心留到醒来的时候。'); return; }
    if (preferences.minimized) patchPreferences({ minimized: false });
    if (opened) closeMenu(true);
    say('送你三颗小爱心。谢谢你慢慢陪着我！', 'happy');
  }
  function celebrate(coins = 0, feedback = '') {
    if (performance.now() < nextCelebrationAt || pet.sleeping || preferences.minimized) return;
    nextCelebrationAt = performance.now() + 10000;
    const extra = coins > 0 ? ` 还攒下了 ${coins} 枚胡萝卜币。` : '';
    if (preferences.chatter) say(dailyLine('win') + extra + (feedback ? ` ${feedback}` : ''), 'happy');
    else say('过关啦，给你一个小兔击掌。', 'happy', { ambient: true });
  }
  function render(save) {
    pet = save.pet;
    const moved = ['x', 'y', 'size', 'minimized'].some((key) => preferences[key] !== save.settings.companion[key]);
    const changed = JSON.stringify(preferences) !== JSON.stringify(save.settings.companion);
    preferences = { ...save.settings.companion };
    if (changed) routine?.interrupt();
    root.dataset.size = preferences.size;
    root.dataset.sleeping = String(pet.sleeping);
    root.dataset.activity = preferences.activity;
    root.classList.toggle('is-minimized', preferences.minimized);
    $('desktop-pet-surface').hidden = preferences.minimized;
    $('desktop-pet-launcher').hidden = !preferences.minimized;
    $('desktop-pet-nickname').textContent = pet.name;
    $('desktop-pet-title').textContent = `${pet.name}的口袋菜单`;
    $('desktop-pet-state').textContent = pet.sleeping ? '正在安心打盹' : '今天也很自在';
    $('desktop-pet-coins').textContent = pet.coins;
    $('desktop-pet-growth').value = pet.growth.xp;
    $('desktop-pet-growth').max = MAX_AFFECTION;
    $('desktop-pet-affection').textContent = `♡ 亲密度 ${pet.growth.xp} / ${MAX_AFFECTION} · ${growthProgress(pet.growth).stage}`;
    $('desktop-rest-label').textContent = pet.sleeping ? '轻轻叫醒' : '睡一会儿';
    $('desktop-pet-activity').textContent = preferences.activity === 'free' ? '自由活动 · 开' : '原地陪伴 · 开';
    $('desktop-pet-activity').setAttribute('aria-pressed', String(preferences.activity === 'free'));
    if (!preferences.chatter) bubble.hidden = true;
    touch.setAttribute('aria-label', `${pet.name}，点击打开照顾菜单，拖动可以换位置`);
    for (const key of ['fullness', 'mood', 'energy', 'cleanliness']) {
      $(`desktop-${key}`).value = pet[key];
      $(`desktop-${key}-value`).textContent = String(pet[key]);
      $(`desktop-${key}`).textContent = String(pet[key]);
      $(`desktop-${key}`).setAttribute('aria-label', `${pet[key]} / 100`);
    }
    $('room-plant').hidden = !pet.equipped.includes('plant');
    $('room-lamp').hidden = !pet.equipped.includes('lamp');
    $('pet-scarf').hidden = !pet.equipped.includes('scarf');
    const { accessory, toy, reaction } = pet.growth.equipped;
    for (const [id, key] of [['pet-gift-accessory', accessory], ['pet-gift-toy', toy]]) {
      $(id).hidden = key === null;
      if (key) { $(id).src = `/assets/arcade/pet-gifts/${key}.svg`; $(id).dataset.gift = key; }
    }
    root.classList.toggle('has-heart-gift', reaction === 'hearts');
    $('desktop-pet-play-gift').hidden = toy === null;
    $('desktop-pet-play-gift').textContent = toy ? `陪它玩${GIFTS[toy].name}` : '玩一会儿小玩具';
    if (pet.sleeping || preferences.minimized) clearGiftEffect();
    if (preferences.minimized) { closeMenu(); bubble.hidden = true; }
    if (!drag && (pet.sleeping || currentPose === 'sleep')) setPose(pet.sleeping ? 'sleep' : 'idle');
    syncRoutine();
    if (moved) layout(); else placeMenu();
    updateYield();
  }
  function updateYield() {
    clearTimeout(quietTimer);
    const busy = gameHovered || heldPointer !== null || performance.now() < busyUntil || (inWorkspace(document.activeElement) && document.activeElement.matches(':focus-visible'));
    const screen = viewport();
    const rect = game.getBoundingClientRect();
    const controls = [...document.querySelectorAll('#arcade button, #arcade input, #arcade select, #site-map, #pixel-doodle #doodle-panel, #rabbit-mailbox #mail-panel, #pixel-aquarium #aqua-panel, #pixel-doodle canvas, #pixel-doodle button, #pixel-doodle input, #pixel-doodle select, #pixel-doodle a, #pixel-stickers, #sticker-layer[data-editing="true"] .pixel-sticker, #sticker-dock, #sharing-corner button, #sharing-corner input, #sharing-corner textarea, #sharing-corner select, #sharing-corner a, #sharing-corner summary, #travel-journal button, .player-toolbar button, #music-toggle, #music-mini-play, #music-mini-stop, #music-open-default, #music-panel button, #music-panel a, #music-panel input, #music-panel select, #music-panel summary, #site-sections, #music-embed-host iframe, .site-footer a')]
      .filter(el => el.getClientRects().length)
      .map(el => { const r = el.getBoundingClientRect(); return { left: r.left - screen.offsetLeft, top: r.top - screen.offsetTop, width: r.width, height: r.height }; });
    const petRect = root.getBoundingClientRect();
    root.classList.toggle('is-yielding', shouldYieldPet({ left: petRect.left - screen.offsetLeft, top: petRect.top - screen.offsetTop }, dimensions(), {
      busy, opened, dragging: !!drag, minimized: preferences.minimized, controls,
      game: { left: rect.left - screen.offsetLeft, top: rect.top - screen.offsetTop, width: rect.width, height: rect.height },
    }));
    // Layout notifications are observations, not user input. Only interrupt an
    // active gesture if the new layout actually makes it unsafe to continue.
    if (routine?.activity() && !dailyAllowed(context())) routine.interrupt();
    deliveryCue?.sync();
    musicCompanion?.sync();
    if (busyUntil > performance.now()) quietTimer = setTimeout(updateYield, busyUntil - performance.now() + 10);
  }
  function beginDaily(kind, { duration, speak, forced = false }) {
    warmAction(kind);
    lastVisualAction=kind;
    root.dataset.behavior = kind;
    const play = petTheaterPlay(kind);
    if (play) {
      if (!forced) theater.markStarted(kind);
      root.dataset.theater = kind;
      theaterScene.hidden = false;
    }
    if(PET_IDLE_ACTIONS.some(a=>a.id===kind))root.dataset.gesture=kind;
    if(kind==='peek'){const center=root.getBoundingClientRect().left+dimensions().width/2;root.dataset.peekDirection=lastPointer&&lastPointer.x<center?'left':'right';}
    $('pet-play-sparkles').hidden = !['peek','hop'].includes(kind);
    if (kind !== 'walk') { poseSequence.play(kind); if (speak) say(ambientLine(kind), null, { ambient: true }); return; }
    const plan = walkPlan();
    if (!plan) { stopDaily(); return; }
    walking = plan;
    root.dataset.direction = String(plan.direction);
    if (speak) say(dailyLine('walk'), null, { ambient: true });
    const started = performance.now();
    const travelDuration = duration;
    function step(time) {
      walkFrame = null;
      if (!walking) return;
      if (!dailyAllowed(context())) { routine.interrupt(); musicCompanion?.interrupt(); stopDaily();updateYield(); return; }
      const progress = Math.min(1, (time - started) / travelDuration);
      const phase=petWalkPhase(progress);
      root.dataset.direction=String(plan.direction*phase.direction);
      const next = { left: plan.from.left + (plan.to.left - plan.from.left) * phase.distance, top: plan.from.top };
      if (obstacles().some((r) => petOverlaps(next, dimensions(), r))) { routine.interrupt();musicCompanion?.interrupt();stopDaily();return; }
      paintPoint(next);
      setPose(phase.paused?'look':WALK_FRAMES[Math.floor((time - started) / 220) % WALK_FRAMES.length]);
      if (progress < 1) walkFrame = requestAnimationFrame(step);
      else { stopDaily(); }
    }
    walkFrame = requestAnimationFrame(step);
  }
  routine = createDailyLife({ durations:{...DAILY_DURATIONS,...PET_THEATER_DURATIONS}, chooseAction:state=>chooseAmbient(state,{lastAction:state.lastAction})?.id??null, getContext: () => ({...context(), lastAction:lastVisualAction,careActive: performance.now() < careUntil || musicCompanion?.active()}), onAction: beginDaily, onStop: stopDaily });
  musicCompanion = createPetMusic({getContext:context,chooseGesture:(state,last)=>chooseAmbient(state,{music:true,lastAction:lastVisualAction??last}), onStart({speak, variant, duration}) {
    routine.interrupt(duration + 3000);
    lastVisualAction=variant;
    const listening=PET_LISTEN_ACTIONS.some(a=>a.id===variant);
    if(!listening)beginDaily(variant,{duration,speak:false});else{root.dataset.behavior='idle';setPose('idle');}
    root.dataset.listening = String(listening);
    root.dataset.musicGesture = variant;
    $('pet-music-notes').hidden = !listening;
    if (speak) say(ambientLine(listening?'music':variant), null, {ambient:true, music:true});
  }, onStop() {
    stopDaily();
    root.dataset.listening = 'false';
    $('pet-music-notes').hidden = true;
    if (musicBubble) { clearTimeout(bubbleTimer); bubble.hidden = true; musicBubble = false; }
  }});
  deliveryCue = createMailDelivery({
    now:()=>performance.now(),
    getState:()=>{
      const state=context();
      return {
        discard:state.hidden || state.minimized || state.sleeping || state.reducedMotion || state.gameView,
        // A courier's own short pose must not cancel itself. Real care still wins.
        allowed:dailyAllowed({...state,careActive:performance.now()<careUntil && careUntil!==deliveryUntil}),
      };
    },
    onStart(){
      routine.interrupt(MAIL_DELIVERY_TIMING.duration+4500);
      musicCompanion.interrupt(MAIL_DELIVERY_TIMING.duration+1000);
      deliveryUntil=performance.now()+MAIL_DELIVERY_TIMING.duration;
      careUntil=deliveryUntil;
      root.dataset.mailDelivery='true';
      if(mailEnvelope)mailEnvelope.hidden=false;
      poseSequence.play('courier');
    },
    onStop(){
      if(careUntil===deliveryUntil)careUntil=0;
      deliveryUntil=0;poseSequence.cancel();
      delete root.dataset.mailDelivery;
      if(mailEnvelope)mailEnvelope.hidden=true;
      if(!drag && performance.now()>=careUntil)setPose(pet.sleeping?'sleep':'idle');
      musicCompanion?.sync();
    },
  });
  document.addEventListener(MAIL_DELIVERY_EVENT,()=>{updateYield();deliveryCue.signal();});
  document.addEventListener(MUSIC_STATE_EVENT, event => musicCompanion.setPlayback(event.detail));

  touch.addEventListener('pointerdown', (event) => {
    if (!event.isPrimary || event.button !== 0) return;
    interact();
    event.preventDefault();
    touch.focus({ preventScroll: true });
    suppressClick = false;
    drag = { pointerId: event.pointerId, x: event.clientX, y: event.clientY, origin: { ...point }, moved: false };
    touch.setPointerCapture(event.pointerId);
  });
  touch.addEventListener('pointermove', (event) => {
    if (event.pointerId !== drag?.pointerId) return;
    if (!drag.moved && !isPetDrag(drag, { x: event.clientX, y: event.clientY })) return;
    if (!drag.moved) {
      drag.moved = true; closeMenu(); clearTimeout(poseTimer); careUntil = 0;
      bubble.hidden = true; root.classList.add('is-dragging'); setPose('drag');
    }
    paintPoint({ left: drag.origin.left + event.clientX - drag.x, top: drag.origin.top + event.clientY - drag.y });
  });
  function endDrag(event, cancelled = false) {
    if (event.pointerId !== drag?.pointerId) return;
    const previous = drag;
    drag = null;
    root.classList.remove('is-dragging');
    setPose(pet.sleeping ? 'sleep' : 'idle');
    suppressClick = previous.moved;
    if (touch.hasPointerCapture(event.pointerId)) touch.releasePointerCapture(event.pointerId);
    if (previous.moved) {
      if (cancelled) paintPoint(previous.origin);
      else patchPreferences(petRatios(point, viewport(), dimensions()));
    }
    interact(); updateYield();
  }
  touch.addEventListener('pointerup', (event) => endDrag(event));
  touch.addEventListener('pointercancel', (event) => endDrag(event, true));
  touch.addEventListener('lostpointercapture', (event) => { if (drag) endDrag(event, true); });
  touch.addEventListener('click', (event) => {
    if (suppressClick && event.detail !== 0) { suppressClick = false; return; }
    suppressClick = false;
    if (opened) closeMenu(); else openMenu();
  });
  touch.addEventListener('contextmenu', (event) => { event.preventDefault(); openMenu(); });
  touch.addEventListener('keydown', (event) => {
    const offsets = { ArrowLeft: [-24, 0], ArrowRight: [24, 0], ArrowUp: [0, -24], ArrowDown: [0, 24] };
    if (!event.altKey || !offsets[event.key]) return;
    event.preventDefault(); interact();
    const [dx, dy] = offsets[event.key];
    paintPoint({ left: point.left + dx, top: point.top + dy });
    patchPreferences(petRatios(point, viewport(), dimensions()));
  });
  $('desktop-pet-name').addEventListener('click', () => { if (opened) closeMenu(); else openMenu(); });
  $('desktop-pet-close').addEventListener('click', () => closeMenu(true));
  $('desktop-pet-minimize').addEventListener('click', () => { patchPreferences({ minimized: true }); $('desktop-pet-launcher').focus({ preventScroll: true }); });
  $('desktop-pet-launcher').addEventListener('click', summon);
  $('pet-show-companion').addEventListener('click', summon);
  document.querySelectorAll('.pet-hero-link, .lobby-summon').forEach(link => link.addEventListener('click', summon));
  $('pet-reset-position').addEventListener('click', () => { closeMenu(); patchPreferences({ x: 1, y: 1, minimized: false }); });
  $('pet-size-select').addEventListener('change', (event) => patchPreferences({ size: event.target.value }));
  $('pet-activity-select').addEventListener('change', (event) => patchPreferences({ activity: event.target.value }));
  $('pet-chatter').addEventListener('change', (event) => patchPreferences({ chatter: event.target.checked }));
  $('desktop-pet-activity').addEventListener('click', () => patchPreferences({ activity: preferences.activity === 'free' ? 'stay' : 'free' }));
  $('pet-preview-daily').addEventListener('click', () => {
    if (pet.sleeping) { say('它睡得正香。先轻轻叫醒，再看看小动作吧。'); return; }
    if (reducedMotion.matches) { say('已跟随你的减少动态效果设置，今天就静静陪你。'); return; }
    if (preferences.minimized) patchPreferences({ minimized: false });
    const kinds = PET_IDLE_ACTIONS.filter(a=>a.id!=='walk'||preferences.activity==='free'&&walkPlan()).map(a=>a.id);
    if (pet.growth.equipped.toy) kinds.push('toy');
    const selected=$('pet-preview-action')?.value;
    const kind = selected&&selected!=='cycle'?selected:kinds[previewIndex++ % kinds.length];
    musicCompanion.interrupt(6500);
    if (!routine.preview(kind)) say('我先安静等一会儿，等你忙完再伸个懒腰。');
  });
  theaterAuto.addEventListener('change', () => {
    refreshTheater();
    if (root.dataset.theater) { routine.interrupt(); musicCompanion.interrupt(6000); }
  });
  $('pet-preview-theater').addEventListener('click', () => {
    refreshTheater();
    if (pet.sleeping) { say('它睡得正香，先轻轻叫醒再看小剧场吧。'); return; }
    if (reducedMotion.matches) { say('已跟随减少动态效果设置，今天就静静陪你。'); return; }
    const selected = $('pet-theater-play').value;
    const play = selected === 'current' ? theater.current()?.play : petTheaterPlay(selected);
    if (!play) return;
    if (preferences.minimized) patchPreferences({minimized:false});
    musicCompanion.interrupt(play.duration + 3000);
    if (!routine.preview(play.id)) say('等你忙完，小剧场再轻轻开幕。');
  });
  document.addEventListener('site:section-change', refreshTheater);
  $('desktop-pet-play-gift').addEventListener('click', playGift);
  $('desktop-pet-stroll').addEventListener('click', () => {
    if (preferences.activity !== 'free') { say('现在是原地陪伴。打开自由活动后，我再去散步。'); return; }
    if (pet.sleeping) { say('小兔还在睡觉，先轻轻叫醒它吧。'); return; }
    if (reducedMotion.matches) { say('已跟随减少动态效果设置，不播放散步动画。'); return; }
    const plan = walkPlan();
    if (!plan) { say('这里没有足够的散步空位。把我拖到网页底部的空白处，再试试吧。'); return; }
    closeMenu();
    if (!routine.preview('walk')) say('等你忙完，我再去旁边散散步。');
  });
  for (const button of menu.querySelectorAll('[data-care]')) button.addEventListener('click', () => onCare(button.dataset.care));
  for (const button of menu.querySelectorAll('[data-pet-manage]')) button.addEventListener('click', () => { closeMenu(); onManage(button.dataset.petManage); });
  root.addEventListener('pointerenter', () => { hovered = true; interact(); });
  root.addEventListener('pointerleave', () => { hovered = false; musicCompanion.sync(); });
  document.addEventListener('pointerdown', (event) => {
    if (opened && !root.contains(event.target) && !menu.contains(event.target)) closeMenu();
    if (root.contains(event.target) || menu.contains(event.target)) return;
    interact();
    if (inDoodle(event.target) || inArcade(event.target) && (!game.hidden || event.target.closest('button,a,input,textarea,select,[contenteditable]'))) { heldPointer = event.pointerId; busyUntil = performance.now() + 8000; }
    updateYield();
  }, true);
  document.addEventListener('pointermove', (event) => {
    if(event.isPrimary!==false)lastPointer={x:event.clientX,y:event.clientY};
    const overGame = inDoodle(event.target) || inArcade(event.target) && (!game.hidden || !!event.target.closest('button,a,input,textarea,select,[contenteditable]'));
    if (overGame === gameHovered) return;
    gameHovered = overGame;
    if (overGame) { interact(); busyUntil = performance.now() + 8000; }
    updateYield();
  }, { passive: true });
  for (const type of ['pointerup', 'pointercancel']) document.addEventListener(type, (event) => {
    if (event.pointerId === heldPointer) { heldPointer = null; busyUntil = performance.now() + 8000; updateYield(); }
  });
  document.addEventListener('focusin', (event) => { if (!menu.contains(event.target)) interact(); updateYield(); });
  document.addEventListener('focusout', () => { queueMicrotask(updateYield); });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && opened) { event.preventDefault(); closeMenu(true); }
    if (inWorkspace(event.target)) { interact(); busyUntil = performance.now() + 8000; updateYield(); }
    else if (event.target.matches('input, textarea, [contenteditable="true"]')) interact();
  });
  document.addEventListener('scroll', () => { routine.interrupt(12000); updateYield(); }, { passive: true });
  document.addEventListener('arcade:game-change', () => { interact(); syncRoutine(); updateYield(); });
  document.addEventListener('arcade:journal-change', updateYield);
  document.addEventListener('arcade:doodle-layout', updateYield);
  document.addEventListener('arcade:music-layout', updateYield);
  document.addEventListener('visibilitychange', () => { clearGiftEffect(); gameHovered = false; heldPointer = null; syncRoutine(); updateYield(); });
  reducedMotion.addEventListener('change', () => { clearGiftEffect(); syncRoutine(); });
  window.addEventListener('resize', queueLayout);
  window.visualViewport?.addEventListener('resize', queueLayout);
  window.visualViewport?.addEventListener('scroll', queueLayout);
  window.addEventListener('blur', () => { windowFocused = false; deliveryCue.cancel(); heldPointer = null; gameHovered = false; routine.pause(); clearGiftEffect(); updateYield(); });
  window.addEventListener('focus', () => { windowFocused = true; syncRoutine(); });
  window.addEventListener('pagehide', () => { pageAway = true; deliveryCue.cancel(); musicCompanion.setPlayback(null); routine.pause(); clearGiftEffect(); clearTimeout(quietTimer); });
  window.addEventListener('pageshow', () => { pageAway = false; windowFocused = document.hasFocus(); syncRoutine(); });
  render(store.get()); layout();
  const initialMusic = $('music-strip-icon').dataset;
  musicCompanion.setPlayback({source:initialMusic.musicSource, status:initialMusic.musicStatus, playing:initialMusic.playing === 'true'});
  return { render, say, summon, closeMenu, greet, celebrate, playGift, previewReaction };
}

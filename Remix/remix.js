'use strict';

const $ = (selector, root = document) => root.querySelector(selector);
const clone = selector => $(selector).content.cloneNode(true);
const pad = n => String(n).padStart(2, '0');
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');

function options(group, items, select, current = items[0][0]) {
  group.replaceChildren();
  for (const [id, name] of items) {
    const button = document.createElement('button');
    button.textContent = name;
    button.dataset.id = id;
    button.setAttribute('aria-pressed', id === current);
    button.onclick = () => {
      for (const item of group.children) item.setAttribute('aria-pressed', button === item);
      select(id);
    };
    group.append(button);
  }
}

// Only the visible player needs a video stream. Keep explicit pauses across scrolling.
function player(root) {
  root.append(clone('#transport'));
  const find = s => $(s, root);
  const video = find('video'), toggle = find('.toggle'), progress = find('.progress');
  const speed = find('.speed'), full = find('.fullscreen'), error = find('.error');
  const rates = [1, 1.5, 2, 0.25, 0.5];
  let source, resumeTime = 0, visible = false, playing = !reducedMotion.matches, rate = 1;
  video.muted = true;
  function updateButton() {
    const label = video.paused ? 'Play' : 'Pause';
    toggle.setAttribute('aria-label', label);
    toggle.title = label;
    $('use', toggle).setAttribute('href', video.paused ? '#play' : '#pause');
  }
  function updateTime() {
    const t = video.currentTime;
    progress.value = t / video.duration || 0;
    progress.style.setProperty('--played', progress.value * 100 + '%');
    const time = root.classList.contains('result-player')
      ? Math.floor(t / 60) + ':' + pad(Math.floor(t % 60))
      : t.toFixed(1) + ' s';
    find('.clock').textContent = time;
    progress.setAttribute('aria-valuetext', time);
  }
  function sync() {
    if (!source || !visible || document.hidden) { video.pause(); return; }
    if (video.getAttribute('src') !== source) {
      video.preload = 'auto';
      video.src = source;
      video.playbackRate = rate;
      video.load();
      updateTime();
    }
    if (playing) {
      video.play().catch(e => {
        if (e.name !== 'AbortError') updateButton();
      });
    } else video.pause();
  }
  video.addEventListener('loadedmetadata', () => {
    if (resumeTime && resumeTime < video.duration) video.currentTime = resumeTime;
    resumeTime = 0;
  });
  function load(file, start = false, keepTime = false) {
    resumeTime = keepTime ? video.currentTime : 0;
    source = 'media/' + file + '.mp4';
    error.hidden = true;
    if (start) playing = true;
    sync();
  }
  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    sync();
  }).observe(root);
  document.addEventListener('visibilitychange', sync);
  video.addEventListener('play', updateButton);
  video.addEventListener('pause', updateButton);
  video.addEventListener('timeupdate', updateTime);
  video.addEventListener('loadeddata', updateTime);
  video.addEventListener('error', () => { error.hidden = false; });
  $('button', error).onclick = () => { error.hidden = true; video.load(); playing = true; sync(); };
  toggle.onclick = video.onclick = () => { playing = video.paused; sync(); };
  progress.oninput = () => {
    if (!isFinite(video.duration)) return;
    video.currentTime = progress.value * (video.duration - 0.001);
    updateTime();
  };
  speed.onclick = () => {
    rate = rates[(rates.indexOf(rate) + 1) % rates.length];
    video.defaultPlaybackRate = video.playbackRate = rate;
    speed.textContent = rate + '×';
  };
  function fullLabel() {
    const expanded = document.fullscreenElement === root || root.classList.contains('expanded');
    full.title = expanded ? 'Exit full screen' : 'Full screen';
    full.setAttribute('aria-label', full.title);
    $('use', full).setAttribute('href', expanded ? '#close' : '#expand');
  }
  full.onclick = async () => {
    if (document.fullscreenElement) await document.exitFullscreen();
    else if (root.classList.contains('expanded')) root.classList.remove('expanded');
    else {
      try { await root.requestFullscreen(); }
      catch { root.classList.add('expanded'); }
    }
    fullLabel();
  };
  document.addEventListener('fullscreenchange', fullLabel);
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && root.classList.contains('expanded')) full.click();
  });
  return {video, load};
}

function results() {
  const items = [
    ['street', 'Street dance'], ['football', 'Football'],
    ['floral', 'Floral dress'], ['bass', 'Bass guitar'],
    ['ribbon', 'Martial arts'], ['sleeves', 'Flowing sleeves'],
    ['walk', 'Footwork'], ['lavender', 'Lavender dress'],
    ['jacket', 'Freestyle'], ['green', 'Green dress']
  ];
  const list = $('.tracks'), view = player($('.result-player'));
  let index = 0;
  function show(i, autoplay = true, fromButton = true) {
    index = (i + items.length) % items.length;
    const [id, name] = items[index];
    $('.counter').textContent = pad(index + 1) + ' / ' + items.length;
    $('#now-playing').textContent = name;
    Array.from(list.children).forEach((item,j) => item.setAttribute('aria-pressed', j === index));
    view.video.poster = 'media/results/' + id + '.webp';
    view.video.setAttribute('aria-label', 'Recomposed performance — ' + name);
    view.load('results/' + id, autoplay);
    if (autoplay && fromButton && view.video.getBoundingClientRect().bottom < innerHeight * 0.45) {
      view.video.scrollIntoView({block:'center'});
    }
  }
  options(list, items, id => show(items.findIndex(item => item[0] === id)));
  for (const item of list.children) {
    const img = new Image();
    img.alt = '';
    img.loading = 'lazy';
    img.src = 'media/results/' + item.dataset.id + '.webp';
    item.prepend(img);
  }
  $('#previous').onclick = () => show(index - 1);
  $('#next').onclick = () => show(index + 1);
  view.video.onended = () => show(index + 1, true, false);
  show(0, false);
}

const baselines = {
  bass: [['4dgs','4DGS'], ['gifstream','GIFStream'], ['spacetime','SpacetimeGS'], ['dualgs','DualGS'], ['reference','Ground truth']],
  dance: [['animatable','Animatable Gaussians'], ['scgs','SC-GS'], ['joint','RePerformer (joint blend)'], ['unet','RePerformer (U-Net skin)']],
  football: [['reperformer','RePerformer'], ['animatable','Animatable Gaussians'], ['scgs','SC-GS']]
};

// Both halves are encoded in a single frame. Draw two source rectangles into one
// coordinate system so the divider still works while seeking or paused.
function comparison(root) {
  const area = $('.compare-player', root);
  area.append(clone('#comparison-view'));
  const {video, load} = player(area);
  const canvas = $('canvas', area), ctx = canvas.getContext('2d', {alpha: false});
  const split = $('.split', area), slider = $('.reveal', area);
  const left = $('.left-label', area), right = $('.right-label', area);
  let prevScene;
  video.addEventListener('emptied', () => split.classList.remove('loaded'));
  function draw() {
    if (video.readyState < 2 || !video.videoWidth) return;
    const w = video.videoWidth / 2, h = video.videoHeight;
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    const x = Math.round(w * slider.value / 100);
    split.classList.add('loaded');
    if (x) ctx.drawImage(video, 0, 0, x, h, 0, 0, x, h);
    if (w > x) ctx.drawImage(video, w+x, 0, w-x, h, x, 0, w-x, h);
  }
  if (video.requestVideoFrameCallback) {
    function frame() { draw(); video.requestVideoFrameCallback(frame); }
    video.requestVideoFrameCallback(frame);
  } else {
    video.addEventListener('playing', function frame() {
      draw();
      if (!video.paused) requestAnimationFrame(frame);
    });
  }
  for (const event of ['loadeddata','seeked','pause']) video.addEventListener(event, draw);
  function reveal() {
    split.style.setProperty('--position', slider.value + '%');
    left.style.opacity = slider.value < 15 ? 0 : 1;
    right.style.opacity = slider.value > 85 ? 0 : 1;
    slider.setAttribute('aria-valuetext', slider.value + '% ' + left.textContent + ', ' + (100-slider.value) + '% REMIX');
    draw();
  }
  function move(event) {
    const rect = slider.getBoundingClientRect();
    slider.value = (event.clientX - rect.left) * 100 / rect.width;
    reveal();
  }
  slider.oninput = reveal;
  slider.onpointerdown = event => {
    if (!event.isPrimary || event.button !== 0) return;
    event.preventDefault();
    slider.focus({preventScroll: true});
    slider.setPointerCapture(event.pointerId);
    move(event);
  };
  slider.onpointermove = event => {
    if (slider.hasPointerCapture(event.pointerId)) move(event);
  };
  function scene(id) {
    area.dataset.scene = id;
    if (id !== 'bass') {
      $('.detail', root).textContent = id === 'dance'
        ? 'Follow the loose sleeves and the hem as the dancer turns.'
        : 'Follow the outline of the ball as it crosses the player’s legs.';
    }
    function method(key) {
      left.textContent = baselines[id].find(([slug]) => slug === key)[1];
      slider.setAttribute('aria-label', 'Compare ' + left.textContent + ' with REMIX');
      if (prevScene !== id) slider.value = 50;
      reveal();
      load('comparisons/' + id + '-' + key, false, prevScene === id);
      prevScene = id;
    }
    options($('.methods', root), baselines[id], method);
    method(baselines[id][0][0]);
  }
  if ($('.scenes', root)) options($('.scenes', root), [['dance','Dance'],['football','Football']], scene);
  scene(area.dataset.scene);
}

const tests = {
  tracking: [
    ['photo', 'Photometric refinement', 'Without photometric refinement', 'Tracking errors accumulate around the arms and the lettering on the shirt.', 'Image cues correct small errors in the motion estimated from geometry.'],
    ['arap', 'Motion completion', 'Without motion completion', 'Where optical flow is unreliable, fine details such as the shirt lettering become noisy.', 'Local rigidity propagates motion from reliable tracks to nearby Gaussians.'],
    ['anchor', 'Anchor loss', 'Without the anchor loss', 'Image-based updates can pull the tracks away from their geometric estimates.', 'The anchor loss keeps positions and rotations close to the estimated motion.']
  ],
  transition: [
    ['arap', 'Dual-reference ARAP', 'Without dual-reference ARAP', 'Blending alone can distort the yellow prop where the two motions meet.', 'Both motion windows guide local geometry as the blend moves from source to target.'],
    ['lambda_rot', 'Rotation regularization', 'Without rotation regularization', 'Neighboring Gaussians can rotate inconsistently. Look for kinks in the yellow prop.', 'The rotation penalty keeps neighboring rotations smooth during the swing.'],
    ['graph', 'Graph-aware reconstruction', 'Sequential reconstruction only', 'States that meet across a new edge are reconstructed separately, leaving visible artifacts in the blend.', 'Reconstructing along graph edges makes the two endpoints more compatible.']
  ]
};
function studies() {
  const root = $('#ablations');
  const {load} = player($('.study-player'));
  const cameras = $('.cameras', root), variants = $('.variants', root);
  let study = 'tracking', camera = 'wide', test = 'photo';
  let previousStudy;
  function show(id) {
    test = id;
    const [, , title, left, right] = tests[study].find(item => item[0] === test);
    $('#removed').textContent = title;
    $('#effect').textContent = left;
    $('#full-effect').textContent = right;
    load('ablations/' + (study === 'tracking' ? camera : study) + '-' + test, false, previousStudy === study);
    previousStudy = study;
  }
  function change(id) {
    study = id;
    cameras.hidden = study !== 'tracking';
    $('.timing', root).hidden = study !== 'transition';
    options(variants, tests[study], show);
    show(tests[study][0][0]);
  }
  options(cameras, [['wide','Wide view'],['detail','Close-up']], id => { camera = id; show(test); });
  options($('.scenes', root), [['tracking','Motion tracking'],['transition','Transition synthesis']], change);
  change(study);
}

function figures() {
  const viewer = $('#viewer'), scroller = $('.image-scroll'), image = $('img', scroller);
  function zoom(on) {
    scroller.classList.toggle('zoomed', on);
    $('#zoom').textContent = on ? 'Zoom out' : 'Zoom in';
    scroller.scrollTop = scroller.scrollLeft = 0;
  }
  document.querySelectorAll('.enlarge').forEach(link => {
    link.onclick = event => {
      if (event.ctrlKey || event.metaKey || !viewer.showModal) return;
      event.preventDefault();
      image.src = link.href;
      image.alt = $('img',link).alt;
      zoom(false);
      viewer.showModal();
    };
  });
  $('#zoom').onclick = image.onclick = () => zoom(!scroller.classList.contains('zoomed'));
  $('#dismiss').onclick = () => viewer.close();
  viewer.onclick = event => { if (event.target === viewer) viewer.close(); };
  // Direct files and numeric loopback origins may not be accepted by the YouTube player.
  const cover = $('.cover');
  const localPreview = location.protocol === 'file:' || ['127.0.0.1','[::1]'].includes(location.hostname);
  if (localPreview) {
    cover.setAttribute('aria-label', 'Play a 20-second preview of interactive motion control');
    cover.classList.add('preview');
  }
  cover.onclick = event => {
    if (event.ctrlKey || event.metaKey) return;
    event.preventDefault();
    if (localPreview) {
      const video = document.createElement('video');
      video.controls = video.playsInline = video.muted = true;
      video.setAttribute('aria-label', 'Interactive motion control preview');
      video.src = 'media/overview-preview.mp4';
      cover.replaceWith(video);
      video.play().catch(() => {});
    } else {
      cover.replaceWith(clone('#youtube'));
    }
  };
}

function navigation() {
  const links = [...document.querySelectorAll('nav a')];
  const targets = links.map(link => $(link.hash));
  function highlight() {
    const top = Math.min(190, innerHeight * 0.3);
    let current = -1;
    targets.forEach((el,i) => { if (el.getBoundingClientRect().top <= top) current = i; });
    links.forEach((link,i) => {
      link.classList.toggle('active', i === current);
      if (i === current) link.setAttribute('aria-current','location');
      else link.removeAttribute('aria-current');
    });
  }
  window.addEventListener('scroll', highlight, {passive:true});
  highlight();
}

// A static field of projected points follows two crossing paths at each margin.
function trajectories() {
  const canvas = $('#trajectories'), ctx = canvas.getContext('2d');
  function render() {
    const width = canvas.clientWidth, height = canvas.clientHeight;
    const ratio = Math.min(2, devicePixelRatio || 1);
    canvas.width = width * ratio;
    canvas.height = height * ratio;
    ctx.scale(ratio,ratio);
    const compact = width < 950;
    const reach = compact ? width * .25 : Math.min(480, width * .24);
    let seed = 321;
    const random = () => ((seed = (1664525 * seed + 1013904223) >>> 0) / 4294967296);
    for (const right of [false, true]) {
      const colors = right ? ['#ed6c8e','#ff8150','#e8599f'] : ['#406dec','#5688f2','#6744d7'];
      const mid = compact ? 58 : height * .43;
      for (let i=0; i< (compact ? 680 : 4300); i++) {
        const t = random();
        const x = right ? width - t*reach : t*reach;
        const spread = (random()+random()+random()-1.5);
        const path = (i%3===0 ? -1 : 1) * (right ? -1 : 1);
        const y = mid + (path * Math.sin(1.1 + t * 4.15) * (1-t*.46) + spread * (1-t*.72)) * (compact ? 28 : 105);
        let fade = (1-t)**1.45;
        if (!compact) {
          const titleBand = Math.min(1, Math.max(0, 2.25 - Math.abs(y / height - .48) * 8));
          const space = Math.max(0, Math.min(1, (width / 2 - t*reach - Math.min(width*.34, 438)) / 160));
          fade *= 1 - titleBand * (1 - space);
        }
        ctx.globalAlpha = fade * (.13 + random()*.55);
        ctx.fillStyle = colors[i%3];
        ctx.beginPath();
        ctx.arc(x,y,random()*(compact ? 1.05 : 1.55) + .32,0,Math.PI*2);
        ctx.fill();
      }
    }
  }
  new ResizeObserver(render).observe(canvas);
}

results();
document.querySelectorAll('.comparison').forEach(comparison);
studies();
figures();
navigation();
trajectories();


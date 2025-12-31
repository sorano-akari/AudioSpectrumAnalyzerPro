const canvas = document.getElementById('audio-visualizer');
const ctx = canvas.getContext('2d');

// --- UI Elements ---
const fileInput = document.getElementById('audio-file');
const fileBtn = document.getElementById('file-select-button');
const playBtn = document.getElementById('toggle-play-button');
const rewindBtn = document.getElementById('rewind-button');
const themeSelect = document.getElementById('theme-select');
const circleCheck = document.getElementById('circle-mode-checkbox');
const trapezoidCheck = document.getElementById('trapezoid-mode-checkbox');
const resSelect = document.getElementById('resolution-mode-select');
const fftRadios = document.getElementsByName('fft-size');
const peakCheck = document.getElementById('peak-hold-checkbox');
const gridCheck = document.getElementById('show-grid-checkbox');
const labelCheck = document.getElementById('show-labels-checkbox');
const colorSelect = document.getElementById('color-select');
const chromaModeSelect = document.getElementById('chroma-mode-select');
const innerRadiusSlider = document.getElementById('inner-radius-slider');
const ampScaleSlider = document.getElementById('amplitude-scale-slider');
const sensitivitySlider = document.getElementById('sensitivity-slider');
const gridSizeSlider = document.getElementById('grid-size-slider');
const labelSizeSlider = document.getElementById('label-size-slider');
const progressBar = document.getElementById('progress-bar');
const playhead = document.getElementById('playhead');
const progressContainer = document.getElementById('progress-bar-container');

// Preset & Lang Buttons
const saveLocalBtn = document.getElementById('save-local-btn');
const exportJsonBtn = document.getElementById('export-json-btn');
const importJsonTrigger = document.getElementById('import-json-trigger');
const importJsonFile = document.getElementById('import-json-file');
const langToggleBtn = document.getElementById('lang-toggle-btn');

// --- Audio State ---
let audioCtx, analyser, source, audioBuffer, dataArray;
let isPlaying = false;
let startTime = 0, pauseTime = 0;
let progressInterval;
let peakDataArray = [];
let currentLang = 'en'; // デフォルト

const TARGET_GROUP_BANDS = 20;
const VERTICAL_STEPS_COMP = 20;

function init() {
    window.addEventListener('resize', resize);
    resize();
    loadFromLocalStorage(); // 自動読み込み
    draw();
}

function resize() {
    canvas.width = canvas.parentElement.clientWidth;
    canvas.height = canvas.parentElement.clientHeight;
}

// --- Language Toggle Logic ---
langToggleBtn.onclick = () => {
    currentLang = (currentLang === 'en') ? 'jp' : 'en';
    updateLanguageUI();
};

function updateLanguageUI() {
    const elements = document.querySelectorAll('[data-en]');
    elements.forEach(el => {
        el.textContent = el.getAttribute(`data-${currentLang}`);
    });
}

// --- Audio Logic ---
fileBtn.onclick = () => {
    if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    fileInput.click();
};

fileInput.onchange = (e) => {
    const file = e.target.files[0];
    if (!file) return;
    fileBtn.textContent = (currentLang === 'jp') ? '処理中...' : 'DECODING...';
    const reader = new FileReader();
    reader.onload = (ev) => {
        audioCtx.decodeAudioData(ev.target.result, (buffer) => {
            audioBuffer = buffer;
            setupAnalyser();
            fileBtn.textContent = (currentLang === 'jp') ? '🎵 読込完了' : '🎵 LOADED';
            playBtn.disabled = false;
            rewindBtn.disabled = false;
            resetPlayback();
        });
    };
    reader.readAsArrayBuffer(file);
};

function setupAnalyser() {
    if (!analyser) analyser = audioCtx.createAnalyser();
    let selectedFFT = 8192;
    fftRadios.forEach(r => { if(r.checked) selectedFFT = parseInt(r.value); });
    analyser.fftSize = selectedFFT;
    analyser.smoothingTimeConstant = 0.85;
    dataArray = new Uint8Array(analyser.frequencyBinCount);
}

fftRadios.forEach(radio => {
    radio.onchange = () => {
        if (analyser) {
            analyser.fftSize = parseInt(radio.value);
            dataArray = new Uint8Array(analyser.frequencyBinCount);
            peakDataArray = [];
        }
    };
});

playBtn.onclick = () => { if (isPlaying) pauseAudio(); else playAudio(); };

function playAudio() {
    if (!audioBuffer) return;
    source = audioCtx.createBufferSource();
    source.buffer = audioBuffer;
    source.connect(analyser);
    analyser.connect(audioCtx.destination);
    startTime = audioCtx.currentTime;
    source.start(0, pauseTime);
    isPlaying = true;
    playBtn.textContent = (currentLang === 'jp') ? '⏸️ 一時停止' : '⏸️ PAUSE';
    startProgress();
    source.onended = () => {
        // 自然終了時のみリセット（シークによる停止は除外）
        const currentPlayTime = pauseTime + (audioCtx.currentTime - startTime);
        if(isPlaying && currentPlayTime >= audioBuffer.duration) resetPlayback();
    };
}

function pauseAudio() {
    if(!source) return;
    source.stop();
    pauseTime += audioCtx.currentTime - startTime;
    isPlaying = false;
    playBtn.textContent = (currentLang === 'jp') ? '▶️ 再生' : '▶️ PLAY';
    clearInterval(progressInterval);
}

function resetPlayback() {
    if(source) { try { source.stop(); } catch(e) {} }
    isPlaying = false;
    pauseTime = 0;
    playBtn.textContent = (currentLang === 'jp') ? '▶️ 再生' : '▶️ PLAY';
    updateProgress(0);
    clearInterval(progressInterval);
}

rewindBtn.onclick = resetPlayback;

function startProgress() {
    clearInterval(progressInterval);
    progressInterval = setInterval(() => {
        const currentPlayTime = isPlaying ? (pauseTime + (audioCtx.currentTime - startTime)) : pauseTime;
        updateProgress(currentPlayTime);
    }, 100);
}

function updateProgress(time) {
    const duration = audioBuffer ? audioBuffer.duration : 0;
    const ratio = duration > 0 ? Math.min(time / duration, 1) : 0;
    progressBar.style.width = (ratio * 100) + '%';
    playhead.style.left = (ratio * 100) + '%';
}

// --- 【修正：シークバー挙動】 ---
progressContainer.onclick = (e) => {
    if (!audioBuffer) return;
    const rect = progressContainer.getBoundingClientRect();
    const seekTime = ((e.clientX - rect.left) / rect.width) * audioBuffer.duration;
    
    if (isPlaying) {
        // 再生中は止まらずにその位置から再生
        if(source) source.stop(); 
        pauseTime = seekTime;
        playAudio();
    } else {
        // 停止・一時停止中は位置移動のみ
        pauseTime = seekTime;
        updateProgress(seekTime);
    }
};

// --- Preset Logic ---

function getSettingsObject() {
    let fftVal = "8192";
    fftRadios.forEach(r => { if(r.checked) fftVal = r.value; });

    return {
        lang: currentLang,
        circleMode: circleCheck.checked,
        trapezoidMode: trapezoidCheck.checked,
        resMode: resSelect.value,
        fftSize: fftVal,
        peakHold: peakCheck.checked,
        showGrid: gridCheck.checked,
        showLabels: labelCheck.checked,
        colorMode: colorSelect.value,
        theme: themeSelect.value,
        chroma: chromaModeSelect.value,
        innerRadius: innerRadiusSlider.value,
        ampScale: ampScaleSlider.value,
        sensitivity: sensitivitySlider.value,
        gridSize: gridSizeSlider.value,
        labelSize: labelSizeSlider.value
    };
}

function applySettings(settings) {
    if (!settings) return;
    currentLang = settings.lang || 'en';
    circleCheck.checked = settings.circleMode;
    trapezoidCheck.checked = settings.trapezoidMode;
    resSelect.value = settings.resMode;
    fftRadios.forEach(r => { r.checked = (r.value === settings.fftSize); });
    peakCheck.checked = settings.peakHold;
    gridCheck.checked = settings.showGrid;
    labelCheck.checked = settings.showLabels;
    colorSelect.value = settings.colorMode;
    themeSelect.value = settings.theme;
    chromaModeSelect.value = settings.chroma;
    innerRadiusSlider.value = settings.innerRadius;
    ampScaleSlider.value = settings.ampScale;
    sensitivitySlider.value = settings.sensitivity;
    gridSizeSlider.value = settings.gridSize;
    labelSizeSlider.value = settings.labelSize;

    document.body.className = settings.theme;
    updateLanguageUI();
    if (analyser) setupAnalyser();
}

saveLocalBtn.onclick = () => {
    localStorage.setItem('audioAnalyzerPreset', JSON.stringify(getSettingsObject()));
    const msg = (currentLang === 'jp') ? "ブラウザに設定を保存しました" : "Saved to browser memory!";
    alert(msg);
};

function loadFromLocalStorage() {
    const saved = localStorage.getItem('audioAnalyzerPreset');
    if (saved) applySettings(JSON.parse(saved));
    else updateLanguageUI();
}

exportJsonBtn.onclick = () => {
    const dataStr = JSON.stringify(getSettingsObject(), null, 4);
    const blob = new Blob([dataStr], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = "analyzer_preset.json";
    link.click();
    URL.revokeObjectURL(url);
};

importJsonTrigger.onclick = () => importJsonFile.click();

importJsonFile.onchange = (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
        try {
            const settings = JSON.parse(ev.target.result);
            applySettings(settings);
            const msg = (currentLang === 'jp') ? "設定を読み込みました" : "Imported successfully!";
            alert(msg);
        } catch (err) {
            alert("Error parsing JSON.");
        }
    };
    reader.readAsText(file);
};

// --- Rendering Core ---

function draw() {
    requestAnimationFrame(draw);
    let bgColor = getComputedStyle(document.body).getPropertyValue('--main-bg').trim();
    const chromaMode = chromaModeSelect.value;
    if (chromaMode === 'green') bgColor = "#00FF00";
    else if (chromaMode === 'blue') bgColor = "#0000FF";
    ctx.fillStyle = bgColor;
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    if (!analyser) return;
    analyser.getByteFrequencyData(dataArray);

    if (circleCheck.checked) drawCircular();
    else drawLinear();
}

function drawLinear() {
    const m = 100;
    const graphW = canvas.width - m * 2;
    const graphH = canvas.height - m * 2;
    const ampBoost = parseFloat(ampScaleSlider.value);
    const sensitivity = parseInt(sensitivitySlider.value);
    const gThick = parseFloat(gridSizeSlider.value);
    const lSize = parseFloat(labelSizeSlider.value);
    const isGroup = (resSelect.value === 'group');

    drawLinearUI(m, m, graphW, graphH, gThick, lSize);

    let numBars = isGroup ? TARGET_GROUP_BANDS : Math.min(dataArray.length, Math.floor(graphW));
    if (peakDataArray.length !== numBars) peakDataArray = new Array(numBars).fill(0);

    const barSpace = graphW / numBars;
    const barW = isGroup ? barSpace * 0.8 : barSpace;
    const groupSize = Math.max(1, Math.floor(dataArray.length / numBars));

    for (let i = 0; i < numBars; i++) {
        let rawVal = 0;
        for (let j = 0; j < groupSize; j++) {
            const idx = i * groupSize + j;
            if (idx < dataArray.length) rawVal = Math.max(rawVal, dataArray[idx]);
        }
        rawVal = Math.max(0, rawVal - sensitivity);
        const intensityRatio = Math.min(rawVal / (255 - sensitivity), 1);
        let finalH = intensityRatio * graphH * ampBoost;
        if (isGroup) {
            const stepH = graphH / VERTICAL_STEPS_COMP;
            finalH = Math.round(finalH / stepH) * stepH;
        }
        updatePeak(i, finalH, graphH);

        ctx.save();
        ctx.translate(m + i * barSpace + barSpace / 2, canvas.height - m);
        ctx.rotate(Math.PI);
        renderBarType(i, numBars, finalH, barW, isGroup, 0, graphH, false, intensityRatio);
        ctx.restore();
    }
}

function drawCircular() {
    const centerX = canvas.width / 2;
    const centerY = canvas.height / 2;
    const innerR = parseInt(innerRadiusSlider.value);
    const ampBoost = parseFloat(ampScaleSlider.value);
    const sensitivity = parseInt(sensitivitySlider.value);
    const gThick = parseFloat(gridSizeSlider.value);
    const lSize = parseFloat(labelSizeSlider.value);
    const isGroup = (resSelect.value === 'group');
    
    const numBars = isGroup ? TARGET_GROUP_BANDS : Math.min(dataArray.length, 720);
    const groupSize = Math.max(1, Math.floor(dataArray.length / numBars));
    const angleStep = (Math.PI * 2) / numBars;
    const maxLen = (Math.min(canvas.width, canvas.height) / 2) - innerR - 40;

    if (peakDataArray.length !== numBars) peakDataArray = new Array(numBars).fill(0);
    
    drawCircularUI(centerX, centerY, innerR, maxLen, gThick, lSize);

    for (let i = 0; i < numBars; i++) {
        let rawVal = 0;
        for (let j = 0; j < groupSize; j++) {
            const idx = i * groupSize + j;
            if (idx < dataArray.length) rawVal = Math.max(rawVal, dataArray[idx]);
        }
        rawVal = Math.max(0, rawVal - sensitivity);
        const intensityRatio = Math.min(rawVal / (255 - sensitivity), 1);
        let finalH = intensityRatio * maxLen * ampBoost;
        if (isGroup) {
            const stepH = maxLen / VERTICAL_STEPS_COMP;
            finalH = Math.round(finalH / stepH) * stepH;
        }
        updatePeak(i, finalH, maxLen);

        const startAngle = i * angleStep;

        if (trapezoidCheck.checked) {
            const mode = colorSelect.value;
            // --- 【修正：HiFi以外でも色を適用】 ---
            if (mode === 'hifi' && !isGroup) {
                const grad = ctx.createRadialGradient(centerX, centerY, innerR, centerX, centerY, innerR + maxLen);
                grad.addColorStop(0, '#00FF00');
                grad.addColorStop(1, '#FF0000');
                ctx.fillStyle = grad;
            } else if (mode === 'hifi' || mode === 'hifi2') {
                ctx.fillStyle = getHiFiColorByRatio(intensityRatio, isGroup);
            } else {
                ctx.fillStyle = getBarColor(i, numBars);
            }

            ctx.beginPath();
            ctx.arc(centerX, centerY, innerR, startAngle, startAngle + angleStep);
            ctx.lineTo(centerX + Math.cos(startAngle + angleStep) * (innerR + finalH), centerY + Math.sin(startAngle + angleStep) * (innerR + finalH));
            ctx.arc(centerX, centerY, innerR + finalH, startAngle + angleStep, startAngle, true);
            ctx.closePath();
            ctx.fill();

            if (peakCheck.checked && peakDataArray[i] > 0) {
                ctx.strokeStyle = '#FF0000';
                ctx.lineWidth = 2;
                ctx.beginPath();
                ctx.arc(centerX, centerY, innerR + peakDataArray[i], startAngle, startAngle + angleStep);
                ctx.stroke();
            }
        } else {
            ctx.save();
            ctx.translate(centerX, centerY);
            ctx.rotate(startAngle + angleStep / 2);
            const barW = ((2 * Math.PI * innerR) / numBars) * 0.8;
            renderBarType(i, numBars, finalH, Math.max(barW, 1), isGroup, innerR, maxLen, true, intensityRatio);
            ctx.restore();
        }
    }
}

function getHiFiColorByRatio(ratio, isGroup) {
    const mode = colorSelect.value;
    if (mode !== 'hifi' && mode !== 'hifi2') return '#FFFFFF';
    if (isGroup) {
        if (ratio < 0.2) return '#00FF00';
        if (ratio < 0.4) return '#ADFF2F';
        if (ratio < 0.6) return '#FFFF00';
        if (ratio < 0.8) return '#FFA500';
        return '#FF0000';
    } else {
        const hue = 120 - (ratio * 120);
        return `hsl(${hue}, 100%, 50%)`;
    }
}

function renderBarType(index, total, h, w, isGroup, offset, maxH, isCircular = false, intensityRatio = 1.0) {
    const mode = colorSelect.value;
    const drawRect = (x, y, width, height) => {
        if (isCircular) ctx.fillRect(x, y, width, height);
        else ctx.fillRect(-height/2, x, height, width);
    };

    if (mode === 'hifi') {
        if (isGroup) {
            const stepH = maxH / VERTICAL_STEPS_COMP;
            for (let b = 0; b < VERTICAL_STEPS_COMP; b++) {
                if (b * stepH < h) {
                    const segmentRatio = b / VERTICAL_STEPS_COMP;
                    ctx.fillStyle = getHiFiColorByRatio(segmentRatio, true);
                    drawRect(offset + b * stepH, -w/2, stepH * 0.8, w);
                }
            }
        } else {
            const grad = ctx.createLinearGradient(isCircular ? offset : 0, 0, isCircular ? offset + maxH : 0, maxH);
            grad.addColorStop(0, '#00FF00');
            grad.addColorStop(1, '#FF0000');
            ctx.fillStyle = grad;
            drawRect(offset, -w/2, h, w);
        }
    } else if (mode === 'hifi2') {
        ctx.fillStyle = getHiFiColorByRatio(intensityRatio, isGroup);
        if (isGroup) {
            const stepH = maxH / VERTICAL_STEPS_COMP;
            for (let b = 0; b < VERTICAL_STEPS_COMP; b++) {
                if (b * stepH < h) drawRect(offset + b * stepH, -w/2, stepH * 0.8, w);
            }
        } else {
            drawRect(offset, -w/2, h, w);
        }
    } else {
        ctx.fillStyle = getBarColor(index, total);
        drawRect(offset, -w/2, h, w);
    }

    if (peakCheck.checked && peakDataArray[index] > 0) {
        ctx.fillStyle = '#FF0000';
        drawRect(offset + peakDataArray[index], -w/2, 3, w);
    }
}

function updatePeak(i, curH, maxH) {
    if (!peakCheck.checked) { peakDataArray[i] = 0; return; }
    if (curH >= peakDataArray[i]) peakDataArray[i] = curH;
    else {
        peakDataArray[i] -= (maxH / 120);
        if (peakDataArray[i] < 0) peakDataArray[i] = 0;
    }
}

function getBarColor(i, total) {
    const mode = colorSelect.value;
    const r = i / total;
    if (mode === 'muffet') return `hsl(${r * 360}, 80%, 60%)`;
    if (mode === 'mono') return `hsl(210, 100%, ${40 + r * 40}%)`;
    if (mode === 'mono_yellow') return '#FFFF00';
    return '#FFFFFF';
}

function drawLinearUI(m, top, w, h, gThick, lSize) {
    ctx.strokeStyle = 'rgba(255,255,255,0.3)';
    ctx.lineWidth = gThick;
    ctx.fillStyle = 'rgba(255,255,255,0.7)';
    ctx.font = `bold ${lSize}px Arial`;

    for (let i = 0; i <= 4; i++) {
        const y = top + (h / 4) * (4 - i);
        if (gridCheck.checked) {
            ctx.beginPath(); ctx.moveTo(m, y); ctx.lineTo(m + w, y); ctx.stroke();
        }
        if (labelCheck.checked) {
            ctx.textAlign = 'right';
            ctx.fillText(`${i * 20}dB`, m - 15, y + (lSize/3));
        }
    }
    
    if (labelCheck.checked) {
        ctx.textAlign = 'center';
        const rate = audioCtx ? audioCtx.sampleRate / 2000 : 22.05;
        [0, 0.25, 0.5, 0.75, 1].forEach(r => {
            const x = m + w * r;
            ctx.fillText(`${(rate * r).toFixed(1)}kHz`, x, top + h + lSize + 10);
        });
    }
}

function drawCircularUI(cx, cy, innerR, maxL, gThick, lSize) {
    ctx.strokeStyle = 'rgba(255,255,255,0.2)';
    ctx.lineWidth = gThick;
    ctx.fillStyle = 'rgba(255,255,255,0.5)';
    ctx.font = `bold ${lSize}px Arial`;
    ctx.textAlign = 'center';

    for (let i = 0; i <= 4; i++) {
        const r = innerR + (maxL / 4) * i;
        if (gridCheck.checked) {
            ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.stroke();
        }
        if (labelCheck.checked) {
            ctx.fillText(`${i * 20}dB`, cx, cy - r - (lSize/2));
        }
    }

    const rate = audioCtx ? audioCtx.sampleRate / 2000 : 22.05;
    for (let i = 0; i < 8; i++) {
        const angle = i * ((Math.PI * 2) / 8);
        if (gridCheck.checked) {
            ctx.beginPath();
            ctx.moveTo(cx + Math.cos(angle) * innerR, cy + Math.sin(angle) * innerR);
            ctx.lineTo(cx + Math.cos(angle) * (innerR + maxL), cy + Math.sin(angle) * (innerR + maxL));
            ctx.stroke();
        }
        if (labelCheck.checked) {
            const freqText = (rate * (i / 8)).toFixed(1) + "k";
            ctx.fillText(freqText, cx + Math.cos(angle) * (innerR + maxL + lSize + 5), cy + Math.sin(angle) * (innerR + maxL + lSize + 5));
        }
    }
}

themeSelect.onchange = (e) => document.body.className = e.target.value;
init();
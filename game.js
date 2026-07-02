// =================================================================
// 🐍 CLASSIC SNAKE ARCADE - 게임 클라이언트 로직 (game.js)
// =================================================================
// 이 프로그램은 고등학생 및 입문자가 게임 개발의 핵심 원리(그리드 좌표계, 고정 틱 루프,
// 입력 큐, Web Audio API, 선형 보간 스무스 무브먼트, 기하학적 뱀 연결 렌더링, 모바일 조작)를 
// 배울 수 있도록 상세한 주석과 함께 작성되었습니다.

// -----------------------------------------------------------------
// 1. 게임 전역 설정 및 상수 정의
// -----------------------------------------------------------------
const GRID_SIZE = 17;
const CELL_SIZE = 34;
const GAME_WIDTH = GRID_SIZE * CELL_SIZE;
const GAME_HEIGHT = GRID_SIZE * CELL_SIZE;

const STATES = {
    START: 'START',
    PLAYING: 'PLAYING',
    GAMEOVER: 'GAMEOVER',
    VICTORY: 'VICTORY'
};

let gameState = STATES.START;
let score = 0; // 먹은 과일 수
let highScore = parseInt(localStorage.getItem('snake_highscore') || '0', 10);

// -----------------------------------------------------------------
// 2. HTML DOM 요소 연결
// -----------------------------------------------------------------
const canvas = document.getElementById('gameCanvas');
const ctx = canvas.getContext('2d');
const scoreVal = document.getElementById('scoreVal');
const highScoreVal = document.getElementById('highScoreVal');

const startOverlay = document.getElementById('startOverlay');
const gameOverOverlay = document.getElementById('gameOverOverlay');
const victoryOverlay = document.getElementById('victoryOverlay');

const startBtn = document.getElementById('startBtn');
const restartLossBtn = document.getElementById('restartLossBtn');
const restartWinBtn = document.getElementById('restartWinBtn');

const finalScoreLoss = document.getElementById('finalScoreLoss');
const finalScoreWin = document.getElementById('finalScoreWin');

// -----------------------------------------------------------------
// 3. 키보드 입력 관리 및 입력 큐 (Input Queue) 시스템
// -----------------------------------------------------------------
let direction = { x: 1, y: 0 }; // 현재 이동 방향 (처음에는 오른쪽)
let inputQueue = [];            // 대기 중인 방향 전환 명령 저장소

window.addEventListener('keydown', (e) => {
    if (gameState !== STATES.PLAYING) return;

    let nextDir = null;
    switch (e.key) {
        case 'ArrowUp':
        case 'w':
        case 'W':
            nextDir = { x: 0, y: -1 };
            break;
        case 'ArrowDown':
        case 's':
        case 'S':
            nextDir = { x: 0, y: 1 };
            break;
        case 'ArrowLeft':
        case 'a':
        case 'A':
            nextDir = { x: -1, y: 0 };
            break;
        case 'ArrowRight':
        case 'd':
        case 'D':
            nextDir = { x: 1, y: 0 };
            break;
    }

    if (nextDir) {
        e.preventDefault();
        handleDpadInput(nextDir);
    }
});

// 입력 제어 헬퍼 함수
function handleDpadInput(nextDir) {
    if (gameState !== STATES.PLAYING) return;

    // 180도 즉시 반대 방향 꺾기 방지
    const lastDir = inputQueue.length > 0 ? inputQueue[inputQueue.length - 1] : direction;
    if (nextDir.x !== -lastDir.x && nextDir.y !== -lastDir.y) {
        if (inputQueue.length < 2) {
            inputQueue.push(nextDir);
        }
    }
}

// -----------------------------------------------------------------
// 4. 모바일 터치 제어계 (Touch Swipe & Virtual D-Pad)
// -----------------------------------------------------------------
// A. 스와이프 제어
let touchStartX = 0;
let touchStartY = 0;

canvas.addEventListener('touchstart', (e) => {
    touchStartX = e.touches[0].clientX;
    touchStartY = e.touches[0].clientY;
    initAudio(); // 터치 시 모바일 오디오 컨텍스트 락 선제 해제
}, { passive: true });

canvas.addEventListener('touchend', (e) => {
    if (gameState !== STATES.PLAYING) return;
    const touchEndX = e.changedTouches[0].clientX;
    const touchEndY = e.changedTouches[0].clientY;

    const dx = touchEndX - touchStartX;
    const dy = touchEndY - touchStartY;
    const absDx = Math.abs(dx);
    const absDy = Math.abs(dy);

    // 30px 이상 밀었을 때 제스처 작동
    if (Math.max(absDx, absDy) > 30) {
        let nextDir = null;
        if (absDx > absDy) {
            nextDir = dx > 0 ? { x: 1, y: 0 } : { x: -1, y: 0 };
        } else {
            nextDir = dy > 0 ? { x: 0, y: 1 } : { x: 0, y: -1 };
        }

        if (nextDir) {
            handleDpadInput(nextDir);
        }
    }
}, { passive: true });

// B. 가상 D-Pad 이벤트 바인딩
function bindDpadButton(id, dir) {
    const btn = document.getElementById(id);
    
    // 모바일 터치이벤트 대응
    btn.addEventListener('touchstart', (e) => {
        e.preventDefault(); // 화면 더블클릭 줌 현상 및 가짜클릭 이벤트 방지
        initAudio();
        playClickSound();
        handleDpadInput(dir);
    }, { passive: false });
    
    // 데스크톱 마우스 클릭 대응
    btn.addEventListener('click', (e) => {
        // 이미 touchstart로 오디오 및 핸들러가 처리된 모바일 환경의 중복 클릭 방지
        if (e.pointerType === 'touch' || e.detail === 0) return;
        initAudio();
        playClickSound();
        handleDpadInput(dir);
    });
}

bindDpadButton('btnUp', { x: 0, y: -1 });
bindDpadButton('btnDown', { x: 0, y: 1 });
bindDpadButton('btnLeft', { x: -1, y: 0 });
bindDpadButton('btnRight', { x: 1, y: 0 });

// -----------------------------------------------------------------
// 5. 뱀(Snake) 데이터 모델
// -----------------------------------------------------------------
let snake = [];
let prevSnake = []; // 보간 렌더링용 이전 틱 위치 저장소

function initSnake() {
    snake = [
        { x: 8, y: 8 },
        { x: 7, y: 8 },
        { x: 6, y: 8 }
    ];
    prevSnake = JSON.parse(JSON.stringify(snake));
    direction = { x: 1, y: 0 };
    inputQueue = [];
}

// -----------------------------------------------------------------
// 6. 과일(Fruit) 스폰 시스템
// -----------------------------------------------------------------
let fruit = { x: 0, y: 0 };

function spawnFruit() {
    const emptyCells = [];
    for (let x = 0; x < GRID_SIZE; x++) {
        for (let y = 0; y < GRID_SIZE; y++) {
            const isSnake = snake.some(segment => segment.x === x && segment.y === y);
            if (!isSnake) {
                emptyCells.push({ x, y });
            }
        }
    }

    if (emptyCells.length === 0) return;

    const randomIdx = Math.floor(Math.random() * emptyCells.length);
    fruit = emptyCells[randomIdx];
}

// -----------------------------------------------------------------
// 7. 게임 핵심 물리 및 로직 업데이트 (Fixed-Tick Update)
// -----------------------------------------------------------------
const TICK_INTERVAL = 0.125; // 1초당 8칸 이동 (0.125초당 1틱)
let tickTimer = 0;           

function update(dt) {
    if (gameState !== STATES.PLAYING) return;

    tickTimer += dt;
    if (tickTimer >= TICK_INTERVAL) {
        tickTimer -= TICK_INTERVAL;
        moveSnake();
    }
}

function moveSnake() {
    prevSnake = JSON.parse(JSON.stringify(snake));

    if (inputQueue.length > 0) {
        const nextDir = inputQueue.shift();
        if (nextDir.x !== direction.x || nextDir.y !== direction.y) {
            playTurnSound();
        }
        direction = nextDir;
    }

    const head = snake[0];
    let nextX = head.x + direction.x;
    let nextY = head.y + direction.y;

    // 벽 충돌 즉시 게임 오버
    if (nextX < 0 || nextX >= GRID_SIZE || nextY < 0 || nextY >= GRID_SIZE) {
        triggerGameOver();
        return;
    }

    // 몸통 충돌
    const isEatenFruit = (nextX === fruit.x && nextY === fruit.y);
    const selfCollisionRange = isEatenFruit ? snake : snake.slice(0, -1);
    const isSelfCollision = selfCollisionRange.some(segment => segment.x === nextX && segment.y === nextY);

    if (isSelfCollision) {
        triggerGameOver();
        return;
    }

    const newHead = { x: nextX, y: nextY };
    snake.unshift(newHead);

    if (isEatenFruit) {
        score++;
        updateUI();
        playEatSound();

        if (snake.length === GRID_SIZE * GRID_SIZE) {
            triggerVictory();
            return;
        }

        spawnFruit();
    } else {
        snake.pop();
    }
}

// -----------------------------------------------------------------
// 8. 실시간 클래식 레트로 아케이드 렌더링 (Tapered Cone Draw)
// -----------------------------------------------------------------
let pulseTime = 0;

function getInterpolatedSegment(i, progress) {
    const curr = snake[i];
    const prev = prevSnake[i] || prevSnake[prevSnake.length - 1] || curr;
    
    const drawX = (prev.x + (curr.x - prev.x) * progress) * CELL_SIZE + CELL_SIZE / 2;
    const drawY = (prev.y + (curr.y - prev.y) * progress) * CELL_SIZE + CELL_SIZE / 2;
    
    return { x: drawX, y: drawY };
}

function getSegmentRadius(i, totalLength) {
    const maxRadius = CELL_SIZE / 2 - 1.5;
    const minRadius = 4.0;
    if (totalLength <= 1) return maxRadius;
    return maxRadius - (maxRadius - minRadius) * (i / (totalLength - 1));
}

function getSegmentColor(i, totalLength) {
    if (totalLength <= 1) return 'hsl(125, 60%, 30%)';
    const startH = 125, startS = 65, startL = 28;
    const endH = 122, endS = 55, endL = 58;
    
    const ratio = i / (totalLength - 1);
    const h = startH + (endH - startH) * ratio;
    const s = startS + (endS - startS) * ratio;
    const l = startL + (endL - startL) * ratio;
    
    return `hsl(${h}, ${s}%, ${l}%)`;
}

function drawConnector(p1, r1, color1, p2, r2, color2) {
    const dx = p2.x - p1.x;
    const dy = p2.y - p1.y;
    const dist = Math.sqrt(dx * dx + dy * dy);
    
    if (dist < 0.01) return;
    
    const ux = dx / dist;
    const uy = dy / dist;
    const nx = -uy;
    const ny = ux;
    
    const p1_left_x = p1.x + nx * r1;
    const p1_left_y = p1.y + ny * r1;
    const p1_right_x = p1.x - nx * r1;
    const p1_right_y = p1.y - ny * r1;
    
    const p2_left_x = p2.x + nx * r2;
    const p2_left_y = p2.y + ny * r2;
    const p2_right_x = p2.x - nx * r2;
    const p2_right_y = p2.y - ny * r2;
    
    ctx.save();
    
    const grad = ctx.createLinearGradient(p1.x, p1.y, p2.x, p2.y);
    grad.addColorStop(0, color1);
    grad.addColorStop(1, color2);
    ctx.fillStyle = grad;
    
    ctx.beginPath();
    ctx.moveTo(p1_left_x, p1_left_y);
    ctx.lineTo(p2_left_x, p2_left_y);
    ctx.lineTo(p2_right_x, p2_right_y);
    ctx.lineTo(p1_right_x, p1_right_y);
    ctx.closePath();
    ctx.fill();
    
    ctx.restore();
}

function draw(dt) {
    ctx.clearRect(0, 0, GAME_WIDTH, GAME_HEIGHT);

    // 1. 격자 그리기
    for (let x = 0; x < GRID_SIZE; x++) {
        for (let y = 0; y < GRID_SIZE; y++) {
            if ((x + y) % 2 === 0) {
                ctx.fillStyle = '#161d15';
            } else {
                ctx.fillStyle = '#1b2219';
            }
            ctx.fillRect(x * CELL_SIZE, y * CELL_SIZE, CELL_SIZE, CELL_SIZE);
        }
    }

    if (gameState === STATES.START) return;

    // 2. 과일 그리기
    pulseTime += dt * 6;
    const pulseRadius = (CELL_SIZE / 2 - 3) + Math.sin(pulseTime) * 1.5;
    const fx = fruit.x * CELL_SIZE + CELL_SIZE / 2;
    const fy = fruit.y * CELL_SIZE + CELL_SIZE / 2;

    ctx.save();
    ctx.fillStyle = '#ff3838';
    ctx.beginPath();
    ctx.arc(fx, fy, pulseRadius, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#8b5a2b';
    ctx.fillRect(fx - 2, fy - pulseRadius - 2, 4, 5);

    ctx.fillStyle = '#4caf50';
    ctx.fillRect(fx + 1, fy - pulseRadius - 4, 3, 3);
    ctx.restore();

    // 3. 뱀 그리기 (선형 보간 테이퍼드 콘)
    let progress = Math.min(tickTimer / TICK_INTERVAL, 1.0);
    if (gameState !== STATES.PLAYING) progress = 1.0;

    for (let i = snake.length - 1; i >= 1; i--) {
        const p_curr = getInterpolatedSegment(i, progress);
        const r_curr = getSegmentRadius(i, snake.length);
        const c_curr = getSegmentColor(i, snake.length);
        
        const p_prev = getInterpolatedSegment(i - 1, progress);
        const r_prev = getSegmentRadius(i - 1, snake.length);
        const c_prev = getSegmentColor(i - 1, snake.length);

        drawConnector(p_curr, r_curr, c_curr, p_prev, r_prev, c_prev);

        ctx.save();
        ctx.fillStyle = c_curr;
        ctx.beginPath();
        ctx.arc(p_curr.x, p_curr.y, r_curr, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
    }

    // 머리
    if (snake.length > 0) {
        const head = getInterpolatedSegment(0, progress);
        const r_head = getSegmentRadius(0, snake.length);
        const c_head = getSegmentColor(0, snake.length);

        ctx.save();
        ctx.fillStyle = c_head;
        ctx.beginPath();
        ctx.arc(head.x, head.y, r_head, 0, Math.PI * 2);
        ctx.fill();

        // 눈동자
        let headDir = direction;
        if (prevSnake && prevSnake[0]) {
            const dx = snake[0].x - prevSnake[0].x;
            const dy = snake[0].y - prevSnake[0].y;
            if (dx !== 0 || dy !== 0) {
                headDir = { x: dx, y: dy };
            }
        }

        ctx.fillStyle = '#ffffff';
        const eyeOffsetRatio = 0.45;
        const eyeAngleOffset = 40 * Math.PI / 180;
        const eyeRadius = 3.5;
        const pupilRadius = 1.5;

        let angle = Math.atan2(headDir.y, headDir.x);

        const leftEyeX = head.x + Math.cos(angle - eyeAngleOffset) * r_head * eyeOffsetRatio;
        const leftEyeY = head.y + Math.sin(angle - eyeAngleOffset) * r_head * eyeOffsetRatio;
        const rightEyeX = head.x + Math.cos(angle + eyeAngleOffset) * r_head * eyeOffsetRatio;
        const rightEyeY = head.y + Math.sin(angle + eyeAngleOffset) * r_head * eyeOffsetRatio;

        ctx.beginPath();
        ctx.arc(leftEyeX, leftEyeY, eyeRadius, 0, Math.PI * 2);
        ctx.arc(rightEyeX, rightEyeY, eyeRadius, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = '#000000';
        const lookOffset = 1.0; 
        const leftPupilX = leftEyeX + Math.cos(angle) * lookOffset;
        const leftPupilY = leftEyeY + Math.sin(angle) * lookOffset;
        const rightPupilX = rightEyeX + Math.cos(angle) * lookOffset;
        const rightPupilY = rightEyeY + Math.sin(angle) * lookOffset;

        ctx.beginPath();
        ctx.arc(leftPupilX, leftPupilY, pupilRadius, 0, Math.PI * 2);
        ctx.arc(rightPupilX, rightPupilY, pupilRadius, 0, Math.PI * 2);
        ctx.fill();

        ctx.restore();
    }
}

// -----------------------------------------------------------------
// 9. 고화질 DPI 스케일링 설정
// -----------------------------------------------------------------
function initCanvas() {
    const dpr = window.devicePixelRatio || 1;
    canvas.width = GAME_WIDTH * dpr;
    canvas.height = GAME_HEIGHT * dpr;
    canvas.style.width = GAME_WIDTH + 'px';
    canvas.style.height = GAME_HEIGHT + 'px';
    ctx.scale(dpr, dpr);
}

// -----------------------------------------------------------------
// 10. 게임 UI 및 정보 패널 업데이트
// -----------------------------------------------------------------
function formatScore(num) {
    return String(num).padStart(3, '0');
}

function updateUI() {
    scoreVal.textContent = formatScore(score);
    highScoreVal.textContent = formatScore(highScore);
}

function showOverlay(state) {
    startOverlay.classList.add('hidden');
    gameOverOverlay.classList.add('hidden');
    victoryOverlay.classList.add('hidden');

    if (state === STATES.START) {
        startOverlay.classList.remove('hidden');
    } else if (state === STATES.GAMEOVER) {
        finalScoreLoss.textContent = score;
        gameOverOverlay.classList.remove('hidden');
    } else if (state === STATES.VICTORY) {
        finalScoreWin.textContent = score;
        victoryOverlay.classList.remove('hidden');
    }
}

// -----------------------------------------------------------------
// 11. 게임 상태 머신 제어
// -----------------------------------------------------------------
function startGame() {
    score = 0;
    gameState = STATES.PLAYING;
    initSnake();
    spawnFruit();
    tickTimer = 0;
    pulseTime = 0;
    updateUI();
    showOverlay(gameState);
}

function triggerGameOver() {
    gameState = STATES.GAMEOVER;
    if (score > highScore) {
        highScore = score;
        localStorage.setItem('snake_highscore', highScore);
    }
    updateUI();
    showOverlay(gameState);
    playGameOverSound();
}

function triggerVictory() {
    gameState = STATES.VICTORY;
    if (score > highScore) {
        highScore = score;
        localStorage.setItem('snake_highscore', highScore);
    }
    updateUI();
    showOverlay(gameState);
    playVictorySound();
}

// -----------------------------------------------------------------
// 12. 이벤트 리스너 바인딩 (터치 포함)
// -----------------------------------------------------------------
function bindOverlayButton(btn, eventType, callback) {
    btn.addEventListener(eventType, (e) => {
        if (eventType === 'touchstart') e.preventDefault();
        initAudio();
        playClickSound();
        callback();
    });
}

bindOverlayButton(startBtn, 'click', startGame);
bindOverlayButton(startBtn, 'touchstart', startGame);

bindOverlayButton(restartLossBtn, 'click', startGame);
bindOverlayButton(restartLossBtn, 'touchstart', startGame);

bindOverlayButton(restartWinBtn, 'click', startGame);
bindOverlayButton(restartWinBtn, 'touchstart', startGame);

// -----------------------------------------------------------------
// 13. 메인 게임 루프 엔진
// -----------------------------------------------------------------
let lastTime = 0;

function gameLoop(timestamp) {
    if (!lastTime) lastTime = timestamp;
    const dt = Math.min((timestamp - lastTime) / 1000, 0.1);
    lastTime = timestamp;

    update(dt);
    draw(dt);

    requestAnimationFrame(gameLoop);
}

// 최초 캔버스 및 화면 설정 초기화
initCanvas();
updateUI();
showOverlay(gameState);
requestAnimationFrame(gameLoop);

// =================================================================
// 🎵 14. Web Audio API 기반의 복고풍 8비트 합성 사운드 효과음 엔진
// =================================================================
let audioCtx = null;

function initAudio() {
    if (!audioCtx) {
        audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    }
    if (audioCtx.state === 'suspended') {
        audioCtx.resume();
    }
}

// 버튼 터치 시 청량한 UI 클릭 효과음
function playClickSound() {
    if (!audioCtx) return;
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    
    osc.type = 'sine';
    osc.frequency.setValueAtTime(600, audioCtx.currentTime);
    
    gain.gain.setValueAtTime(0.08, audioCtx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + 0.05);
    
    osc.connect(gain);
    gain.connect(audioCtx.destination);
    
    osc.start();
    osc.stop(audioCtx.currentTime + 0.05);
}

function playEatSound() {
    if (!audioCtx) return;
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(523.25, audioCtx.currentTime); // C5
    osc.frequency.exponentialRampToValueAtTime(1046.50, audioCtx.currentTime + 0.1); // C6
    
    gain.gain.setValueAtTime(0.12, audioCtx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.01, audioCtx.currentTime + 0.1);
    
    osc.connect(gain);
    gain.connect(audioCtx.destination);
    
    osc.start();
    osc.stop(audioCtx.currentTime + 0.1);
}

function playTurnSound() {
    if (!audioCtx) return;
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    
    osc.type = 'sine';
    osc.frequency.setValueAtTime(220, audioCtx.currentTime);
    
    gain.gain.setValueAtTime(0.04, audioCtx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + 0.02);
    
    osc.connect(gain);
    gain.connect(audioCtx.destination);
    
    osc.start();
    osc.stop(audioCtx.currentTime + 0.02);
}

function playGameOverSound() {
    if (!audioCtx) return;
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(260, audioCtx.currentTime);
    osc.frequency.linearRampToValueAtTime(80, audioCtx.currentTime + 0.55);
    
    gain.gain.setValueAtTime(0.12, audioCtx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.01, audioCtx.currentTime + 0.55);
    
    osc.connect(gain);
    gain.connect(audioCtx.destination);
    
    osc.start();
    osc.stop(audioCtx.currentTime + 0.55);
}

function playVictorySound() {
    if (!audioCtx) return;
    const now = audioCtx.currentTime;
    
    const playNote = (freq, start, duration) => {
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        osc.type = 'square';
        osc.frequency.setValueAtTime(freq, start);
        
        gain.gain.setValueAtTime(0.08, start);
        gain.gain.exponentialRampToValueAtTime(0.01, start + duration);
        
        osc.connect(gain);
        gain.connect(audioCtx.destination);
        osc.start(start);
        osc.stop(start + duration);
    };
    
    playNote(261.63, now, 0.1);
    playNote(329.63, now + 0.1, 0.1);
    playNote(392.00, now + 0.2, 0.1);
    playNote(523.25, now + 0.3, 0.1);
    playNote(659.25, now + 0.4, 0.1);
    playNote(783.99, now + 0.5, 0.4);
}

// =================================================================
// 🐍 CLASSIC SNAKE ARCADE - 게임 클라이언트 로직 (game.js)
// =================================================================
// 이 프로그램은 고등학생 및 입문자가 게임 개발의 핵심 원리(그리드 좌표계, 고정 틱 루프,
// 입력 큐, Web Audio API, 선형 보간 스무스 무브먼트, 기하학적 뱀 연결 렌더링)를 
// 배울 수 있도록 상세한 주석과 함께 작성되었습니다.

// -----------------------------------------------------------------
// 1. 게임 전역 설정 및 상수 정의
// -----------------------------------------------------------------
// 17x17 격자 크기를 정의합니다.
const GRID_SIZE = 17;
// 각 격자 셀의 물리적 픽셀 크기입니다.
const CELL_SIZE = 34;
// 캔버스의 논리적 전체 크기입니다 (17 * 34 = 578px)
const GAME_WIDTH = GRID_SIZE * CELL_SIZE;
const GAME_HEIGHT = GRID_SIZE * CELL_SIZE;

// 게임의 진행 상태를 정의하는 상태 머신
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

        // 180도 즉시 반대 방향 꺾기 방지
        const lastDir = inputQueue.length > 0 ? inputQueue[inputQueue.length - 1] : direction;
        if (nextDir.x !== -lastDir.x && nextDir.y !== -lastDir.y) {
            if (inputQueue.length < 2) {
                inputQueue.push(nextDir);
            }
        }
    }
});

// -----------------------------------------------------------------
// 4. 뱀(Snake) 데이터 모델
// -----------------------------------------------------------------
let snake = [];
let prevSnake = []; // 부드러운 애니메이션 보간을 위한 직전 틱의 뱀 위치 정보

function initSnake() {
    snake = [
        { x: 8, y: 8 }, // 머리
        { x: 7, y: 8 }, // 몸통 1
        { x: 6, y: 8 }  // 몸통 2
    ];
    prevSnake = JSON.parse(JSON.stringify(snake));
    direction = { x: 1, y: 0 }; // 초기 방향: 오른쪽
    inputQueue = [];
}

// -----------------------------------------------------------------
// 5. 과일(Fruit) 스폰 시스템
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
// 6. 게임 핵심 물리 및 로직 업데이트 (Fixed-Tick Update)
// -----------------------------------------------------------------
const TICK_INTERVAL = 0.125; // 1초당 8칸 이동 (0.125초당 1틱)
let tickTimer = 0;           // 누적 타임 카운터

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

    // 1. 입력 큐 방향 적용
    if (inputQueue.length > 0) {
        const nextDir = inputQueue.shift();
        if (nextDir.x !== direction.x || nextDir.y !== direction.y) {
            playTurnSound();
        }
        direction = nextDir;
    }

    // 2. 머리 다음 좌표 계산
    const head = snake[0];
    let nextX = head.x + direction.x;
    let nextY = head.y + direction.y;

    // [벽 충돌 사망 판정]: 격자 테두리를 벗어나면 즉시 게임 오버 (워프 없음)
    if (nextX < 0 || nextX >= GRID_SIZE || nextY < 0 || nextY >= GRID_SIZE) {
        triggerGameOver();
        return;
    }

    // 3. 자기 자신과의 충돌 판정
    const isEatenFruit = (nextX === fruit.x && nextY === fruit.y);
    const selfCollisionRange = isEatenFruit ? snake : snake.slice(0, -1);
    const isSelfCollision = selfCollisionRange.some(segment => segment.x === nextX && segment.y === nextY);

    if (isSelfCollision) {
        triggerGameOver();
        return;
    }

    // 4. 머리 추가
    const newHead = { x: nextX, y: nextY };
    snake.unshift(newHead);

    // 5. 과일 획득 판정
    if (isEatenFruit) {
        score++;
        updateUI();
        playEatSound();

        // 289칸 완벽 클리어
        if (snake.length === GRID_SIZE * GRID_SIZE) {
            triggerVictory();
            return;
        }

        spawnFruit();
    } else {
        snake.pop(); // 꼬리 자르기
    }
}

// -----------------------------------------------------------------
// 7. 실시간 클래식 레트로 아케이드 렌더링 (Tapered Cone Draw)
// -----------------------------------------------------------------
let pulseTime = 0;

// 각 마디의 이전 프레임 위치와 현재 프레임 위치를 선형 보간하여 미끄러지듯 나아가게 만듭니다.
function getInterpolatedSegment(i, progress) {
    const curr = snake[i];
    const prev = prevSnake[i] || prevSnake[prevSnake.length - 1] || curr;
    
    // 격자상의 가상 좌표계를 캔버스 픽셀 중심 좌표계로 변환하여 반환합니다.
    const drawX = (prev.x + (curr.x - prev.x) * progress) * CELL_SIZE + CELL_SIZE / 2;
    const drawY = (prev.y + (curr.y - prev.y) * progress) * CELL_SIZE + CELL_SIZE / 2;
    
    return { x: drawX, y: drawY };
}

// 마디의 인덱스에 따라 꼬리로 갈수록 점진적으로 얇아지는 반지름을 계산합니다 (콘 형태)
function getSegmentRadius(i, totalLength) {
    const maxRadius = CELL_SIZE / 2 - 1.5; // 머리 반지름 (약 15.5px)
    const minRadius = 4.0;                // 꼬리 끝 반지름 (4px)
    if (totalLength <= 1) return maxRadius;
    
    // 선형 보간 계산 (i가 커질수록 반지름 감소)
    return maxRadius - (maxRadius - minRadius) * (i / (totalLength - 1));
}

// 마디의 인덱스에 따라 머리(진녹색)부터 꼬리(연녹색)까지 그라데이션 HSL 색상을 계산합니다
function getSegmentColor(i, totalLength) {
    if (totalLength <= 1) return 'hsl(125, 60%, 30%)';
    const startH = 125, startS = 65, startL = 28; // 머리 HSL (진하고 무거운 초록)
    const endH = 122, endS = 55, endL = 58;       // 꼬리 HSL (화사한 연초록)
    
    const ratio = i / (totalLength - 1);
    const h = startH + (endH - startH) * ratio;
    const s = startS + (endS - startS) * ratio;
    const l = startL + (endL - startL) * ratio;
    
    return `hsl(${h}, ${s}%, ${l}%)`;
}

// 뱀 마디 사이의 빈 틈을 사다리꼴로 매끄럽게 메우는 기하학적 커넥터(Tapered Capsule)를 그립니다
function drawConnector(p1, r1, color1, p2, r2, color2) {
    const dx = p2.x - p1.x;
    const dy = p2.y - p1.y;
    const dist = Math.sqrt(dx * dx + dy * dy);
    
    if (dist < 0.01) return; // 두 위치가 같으면 그리지 않음
    
    // 법선(수직) 단위 벡터 계산
    const ux = dx / dist;
    const uy = dy / dist;
    const nx = -uy;
    const ny = ux;
    
    // 시작 마디(p1)의 양 끝 접점 좌표
    const p1_left_x = p1.x + nx * r1;
    const p1_left_y = p1.y + ny * r1;
    const p1_right_x = p1.x - nx * r1;
    const p1_right_y = p1.y - ny * r1;
    
    // 종료 마디(p2)의 양 끝 접점 좌표
    const p2_left_x = p2.x + nx * r2;
    const p2_left_y = p2.y + ny * r2;
    const p2_right_x = p2.x - nx * r2;
    const p2_right_y = p2.y - ny * r2;
    
    ctx.save();
    
    // 두 점 사이를 부드럽게 잇는 선형 그라데이션 칠하기
    const grad = ctx.createLinearGradient(p1.x, p1.y, p2.x, p2.y);
    grad.addColorStop(0, color1);
    grad.addColorStop(1, color2);
    ctx.fillStyle = grad;
    
    // 사다리꼴 형태의 연결 외형 드로잉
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

    // 1. 체스판 스타일 격자 디자인 그리기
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

    // 2. 과일 그리기 (빨간색 레트로 사과)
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

    // 3. 뱀 그리기 (선형 보간 + 콘 모양 그라데이션 일체형 렌더링)
    let progress = Math.min(tickTimer / TICK_INTERVAL, 1.0);
    if (gameState !== STATES.PLAYING) progress = 1.0;

    // 꼬리(마지막 마디)부터 머리(0번 마디) 역순으로 렌더링하여 
    // 레이어 오버랩이 머리방향 위로 차곡차곡 자연스럽게 쌓이게 합니다.
    for (let i = snake.length - 1; i >= 1; i--) {
        const p_curr = getInterpolatedSegment(i, progress);
        const r_curr = getSegmentRadius(i, snake.length);
        const c_curr = getSegmentColor(i, snake.length);
        
        const p_prev = getInterpolatedSegment(i - 1, progress); // 머리 쪽 마디
        const r_prev = getSegmentRadius(i - 1, snake.length);
        const c_prev = getSegmentColor(i - 1, snake.length);

        // 3-1. 두 마디 사이를 이어주는 연결 패널 그리기
        drawConnector(p_curr, r_curr, c_curr, p_prev, r_prev, c_prev);

        // 3-2. 현재 마디 원형 그리기
        ctx.save();
        ctx.fillStyle = c_curr;
        ctx.beginPath();
        ctx.arc(p_curr.x, p_curr.y, r_curr, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
    }

    // 3-3. 가장 상단에 덮어 씌울 머리(Head) 단독 그리기
    if (snake.length > 0) {
        const head = getInterpolatedSegment(0, progress);
        const r_head = getSegmentRadius(0, snake.length);
        const c_head = getSegmentColor(0, snake.length);

        ctx.save();
        ctx.fillStyle = c_head;
        ctx.beginPath();
        ctx.arc(head.x, head.y, r_head, 0, Math.PI * 2);
        ctx.fill();

        // 3-4. 머리 위에 동그란 눈동자(Eyes) 그리기
        let headDir = direction;
        if (prevSnake && prevSnake[0]) {
            const dx = snake[0].x - prevSnake[0].x;
            const dy = snake[0].y - prevSnake[0].y;
            if (dx !== 0 || dy !== 0) {
                headDir = { x: dx, y: dy };
            }
        }

        ctx.fillStyle = '#ffffff'; // 눈의 흰자
        const eyeOffsetRatio = 0.45; // 머리 중심으로부터 눈 중심까지의 거리 비율
        const eyeAngleOffset = 40 * Math.PI / 180; // 진행방향 정면 기준 눈 배치 각도(40도)
        const eyeRadius = 3.5;
        const pupilRadius = 1.5;

        // 진행 방향 각도 계산
        let angle = Math.atan2(headDir.y, headDir.x);

        // 좌/우 눈 중심 위치 계산
        const leftEyeX = head.x + Math.cos(angle - eyeAngleOffset) * r_head * eyeOffsetRatio;
        const leftEyeY = head.y + Math.sin(angle - eyeAngleOffset) * r_head * eyeOffsetRatio;
        const rightEyeX = head.x + Math.cos(angle + eyeAngleOffset) * r_head * eyeOffsetRatio;
        const rightEyeY = head.y + Math.sin(angle + eyeAngleOffset) * r_head * eyeOffsetRatio;

        // 눈 흰자 그리기
        ctx.beginPath();
        ctx.arc(leftEyeX, leftEyeY, eyeRadius, 0, Math.PI * 2);
        ctx.arc(rightEyeX, rightEyeY, eyeRadius, 0, Math.PI * 2);
        ctx.fill();

        // 눈동자 (검은자) 그리기 - 진행 방향 전방을 강렬하게 주시하도록 오프셋 적용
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
// 8. 고화질 DPI 스케일링 설정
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
// 9. 게임 UI 및 정보 패널 업데이트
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
// 10. 게임 상태 머신 제어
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
// 11. 이벤트 리스너 바인딩
// -----------------------------------------------------------------
startBtn.addEventListener('click', () => { initAudio(); startGame(); });
restartLossBtn.addEventListener('click', () => { initAudio(); startGame(); });
restartWinBtn.addEventListener('click', () => { initAudio(); startGame(); });

// -----------------------------------------------------------------
// 12. 메인 게임 루프 엔진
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
// 🎵 13. Web Audio API 기반의 복고풍 8비트 합성 사운드 효과음 엔진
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

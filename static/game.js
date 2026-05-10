import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

// ===== シーン =====
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x1a1a2e);

// ===== カメラ =====
const camera = new THREE.PerspectiveCamera(45, window.innerWidth / window.innerHeight, 0.1, 100);
// Z軸を「上」として扱うことで、左右ドラッグが盤面の垂直軸(Z)周りの水平回転になる
camera.up.set(0, 0, 1);
camera.position.set(10, -8, 8);
camera.lookAt(1.5, 1.5, 1.5);

// ===== レンダラー =====
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.setPixelRatio(window.devicePixelRatio);
renderer.shadowMap.enabled = true;
document.getElementById('canvas-container').appendChild(renderer.domElement);

// ===== OrbitControls =====
const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.dampingFactor = 0.05;
controls.target.set(1.5, 1.5, 1.5);
controls.minDistance = 5;
controls.maxDistance = 20;
// 仰俯角を制限: 真上(0)〜ほぼ水平(80°)の範囲に収め、裏返り防止
controls.minPolarAngle = Math.PI / 8;      // 22.5° — 真上から見すぎない
controls.maxPolarAngle = Math.PI * 0.45;   // 81°  — 水平に近い角度まで許可

// ===== ライティング =====
scene.add(new THREE.AmbientLight(0xffffff, 0.6));
const dirLight = new THREE.DirectionalLight(0xffffff, 0.8);
dirLight.position.set(5, 5, 10);
dirLight.castShadow = true;
scene.add(dirLight);

// ===== ボードフレーム =====

// 柱
const pillarGeo = new THREE.CylinderGeometry(0.05, 0.05, 4, 8);
const pillarMat = new THREE.MeshStandardMaterial({ color: 0x556688, metalness: 0.4, roughness: 0.6 });
for (let x = 0; x < 4; x++) {
    for (let y = 0; y < 4; y++) {
        const pillar = new THREE.Mesh(pillarGeo, pillarMat);
        // CylinderGeometry は Y軸方向に伸びるので、z方向に向けるため回転
        pillar.rotation.x = Math.PI / 2;
        pillar.position.set(x, y, 1.5);
        scene.add(pillar);
    }
}

// 床面
const floorGeo = new THREE.BoxGeometry(4.5, 4.5, 0.1);
const floorMat = new THREE.MeshStandardMaterial({ color: 0x223355, metalness: 0.2, roughness: 0.8 });
const floor = new THREE.Mesh(floorGeo, floorMat);
floor.position.set(1.5, 1.5, -0.1);
floor.receiveShadow = true;
scene.add(floor);

// ワイヤーフレームのグリッド枠
const boardBox = new THREE.BoxGeometry(4, 4, 4);
const edges = new THREE.EdgesGeometry(boardBox);
const wireframe = new THREE.LineSegments(edges, new THREE.LineBasicMaterial({ color: 0x334466 }));
wireframe.position.set(1.5, 1.5, 1.5);
scene.add(wireframe);

// ===== コライダー（透明・クリック判定用）=====
const colliders = [];

for (let x = 0; x < 4; x++) {
    for (let y = 0; y < 4; y++) {
        const geo = new THREE.BoxGeometry(0.8, 0.8, 4.0);
        const mat = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false });
        const mesh = new THREE.Mesh(geo, mat);
        mesh.position.set(x, y, 1.5);
        mesh.userData = { x, y };
        scene.add(mesh);
        colliders.push(mesh);
    }
}

// ===== マテリアル定義 =====
const player1Mat = new THREE.MeshStandardMaterial({ color: 0xff4444, metalness: 0.2, roughness: 0.5 });
const player2Mat = new THREE.MeshStandardMaterial({ color: 0x4444ff, metalness: 0.2, roughness: 0.5 });
const winMat = new THREE.MeshStandardMaterial({
    color: 0xffff00,
    emissive: 0xffaa00,
    emissiveIntensity: 0.8,
    metalness: 0.5,
    roughness: 0.3
});
const ghostMat = new THREE.MeshStandardMaterial({ color: 0xff4444, transparent: true, opacity: 0.3 });
const sphereGeo = new THREE.SphereGeometry(0.4, 16, 16);

// ===== 状態管理 =====
let gameState = null;
let isPlayerTurn = true;
let pieceMeshes = [];
let winPieceMeshes = [];
let ghostMesh = null;
let lastPieceMesh = null;      // #4: 直前コマのリングハイライト
let currentDifficulty = 'medium';
let currentMode = 'pvc';       // 'pvc' | 'pvp'
let currentFirstPlayer = 1;    // 1 | 2

// #1: 落下アニメーション管理
let fallingPieces = [];        // { mesh, targetZ }
let lastState = null;          // 直前の盤面（新コマ判定用）

// ドラッグ検出（OrbitControls 操作中のクリックを無視する）
let mouseDownPos = { x: 0, y: 0 };
let isDragging = false;
const DRAG_THRESHOLD = 5; // px

renderer.domElement.addEventListener('mousedown', (event) => {
    mouseDownPos.x = event.clientX;
    mouseDownPos.y = event.clientY;
    isDragging = false;
});

renderer.domElement.addEventListener('mousemove', (event) => {
    const dx = event.clientX - mouseDownPos.x;
    const dy = event.clientY - mouseDownPos.y;
    if (Math.sqrt(dx * dx + dy * dy) > DRAG_THRESHOLD) {
        isDragging = true;
    }
});

// #10: タッチ操作対応（タップで列選択、スワイプで回転は OrbitControls に委譲）
renderer.domElement.addEventListener('touchstart', (e) => {
    mouseDownPos.x = e.touches[0].clientX;
    mouseDownPos.y = e.touches[0].clientY;
    isDragging = false;
}, { passive: true });

renderer.domElement.addEventListener('touchmove', (e) => {
    const dx = e.touches[0].clientX - mouseDownPos.x;
    const dy = e.touches[0].clientY - mouseDownPos.y;
    if (Math.sqrt(dx * dx + dy * dy) > DRAG_THRESHOLD) isDragging = true;
}, { passive: true });

renderer.domElement.addEventListener('touchend', (e) => {
    if (isDragging || !isPlayerTurn || !gameState || gameState.game_over) return;
    const t = e.changedTouches[0];
    mouse.x = (t.clientX / window.innerWidth) * 2 - 1;
    mouse.y = -(t.clientY / window.innerHeight) * 2 + 1;
    raycaster.setFromCamera(mouse, camera);
    const hits = raycaster.intersectObjects(colliders);
    if (hits.length === 0) return;
    makeMove(hits[0].object.userData.x, hits[0].object.userData.y);
});

// ===== ヘルパー関数 =====

function getColumnHeight(x, y) {
    if (!gameState) return 0;
    const col = gameState.grid[x][y];
    for (let z = 0; z < 4; z++) {
        if (col[z] === 0) return z;
    }
    return 4;
}

function showResult(winner) {
    const overlay = document.getElementById('result-overlay');
    const msg = document.getElementById('result-message');
    if (winner === null) {
        msg.textContent = '引き分け！';
    } else if (currentMode === 'pvp') {
        msg.textContent = winner === 1 ? 'プレイヤー1 (赤) の勝ち！' : 'プレイヤー2 (青) の勝ち！';
    } else {
        msg.textContent = winner === 1 ? 'あなたの勝ち！🎉' : 'CPUの勝ち！';
    }
    overlay.style.display = 'flex';
}

function updateStatusMessage() {
    if (!gameState || gameState.game_over) return;
    const el = document.getElementById('status-message');
    if (currentMode === 'pvp') {
        el.textContent = gameState.current_player === 1
            ? 'プレイヤー1 (赤) の番'
            : 'プレイヤー2 (青) の番';
    } else {
        el.textContent = 'あなたの番です';
    }
}

function updateUndoButton(state) {
    document.getElementById('undo-btn').disabled = !(state && state.can_undo);
}

function updateUI() {
    // 難易度セレクターはCPU対戦時のみ表示
    document.getElementById('difficulty-selector').style.display =
        currentMode === 'pvc' ? 'flex' : 'none';

    // 先後ボタンのラベルをモードに合わせて更新
    document.getElementById('order-btn-1').textContent =
        currentMode === 'pvc' ? 'あなた' : 'プレイヤー1';
    document.getElementById('order-btn-2').textContent =
        currentMode === 'pvc' ? 'CPU' : 'プレイヤー2';

    // プレイヤー情報ラベルを更新
    document.getElementById('player1-label').textContent =
        currentMode === 'pvc' ? 'あなた ●' : 'プレイヤー1 ●';
    document.getElementById('player2-label').textContent =
        currentMode === 'pvc' ? 'CPU ○' : 'プレイヤー2 ●';
}

// ===== renderBoard =====
// animateDrop=true のとき、lastState と比較して新しいコマを落下アニメーションさせる
function renderBoard(state, animateDrop = false) {
    pieceMeshes.forEach(m => scene.remove(m));
    pieceMeshes = [];
    winPieceMeshes = [];
    fallingPieces = [];

    if (ghostMesh) { scene.remove(ghostMesh); ghostMesh = null; }

    // #4: 直前コマのリングハイライトを更新
    if (lastPieceMesh) { scene.remove(lastPieceMesh); lastPieceMesh = null; }
    if (state.last_move) {
        const [lx, ly, lz] = state.last_move;
        const ring = new THREE.Mesh(
            new THREE.TorusGeometry(0.48, 0.05, 8, 24),
            new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xffffff, emissiveIntensity: 0.6 })
        );
        ring.position.set(lx, ly, lz);
        ring.rotation.x = Math.PI / 2;  // 水平リングに向ける
        scene.add(ring);
        lastPieceMesh = ring;
    }

    const winSet = new Set();
    (state.win_line || []).forEach(([x, y, z]) => winSet.add(`${x},${y},${z}`));

    for (let x = 0; x < 4; x++) {
        for (let y = 0; y < 4; y++) {
            for (let z = 0; z < 4; z++) {
                const val = state.grid[x][y][z];
                if (val === 0) continue;

                const isWin = winSet.has(`${x},${y},${z}`);
                const mat = isWin ? winMat.clone() : (val === 1 ? player1Mat : player2Mat);
                const mesh = new THREE.Mesh(sphereGeo, mat);
                mesh.castShadow = true;

                // #1: 直前の状態になかったコマを落下アニメーションさせる
                const isNew = animateDrop && lastState && lastState.grid[x][y][z] === 0;
                mesh.position.set(x, y, isNew ? 4.5 : z);
                if (isNew) fallingPieces.push({ mesh, targetZ: z });

                scene.add(mesh);
                pieceMeshes.push(mesh);
                if (isWin) winPieceMeshes.push(mesh);
            }
        }
    }

    lastState = structuredClone(state);
}

// ===== Raycaster =====
const raycaster = new THREE.Raycaster();
const mouse = new THREE.Vector2();

// ===== クリック判定 =====
renderer.domElement.addEventListener('click', (event) => {
    // ドラッグ操作の場合はクリックを無視
    if (isDragging) return;
    if (!isPlayerTurn || !gameState || gameState.game_over) return;

    mouse.x = (event.clientX / window.innerWidth) * 2 - 1;
    mouse.y = -(event.clientY / window.innerHeight) * 2 + 1;

    raycaster.setFromCamera(mouse, camera);
    const intersects = raycaster.intersectObjects(colliders);
    if (intersects.length === 0) return;

    const { x, y } = intersects[0].object.userData;
    makeMove(x, y);
});

// ===== makeMove =====
async function makeMove(x, y) {
    isPlayerTurn = false;

    // ゴーストを削除
    if (ghostMesh) { scene.remove(ghostMesh); ghostMesh = null; }

    if (currentMode === 'pvc') {
        // プレイヤーのコマを落下アニメーション付きですぐ表示
        const z = getColumnHeight(x, y);
        const optMesh = new THREE.Mesh(sphereGeo, player1Mat);
        optMesh.position.set(x, y, 4.5);  // ボード上から落下開始
        optMesh.castShadow = true;
        scene.add(optMesh);
        pieceMeshes.push(optMesh);
        fallingPieces.push({ mesh: optMesh, targetZ: z });

        // renderBoard 呼び出し時にこのコマを再アニメーションしないよう lastState を更新
        if (lastState) {
            lastState = structuredClone(lastState);
            lastState.grid[x][y][z] = 1;
        }

        document.getElementById('status-message').textContent = 'CPUが考えています...';
    }

    try {
        const res = await fetch('/move', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ x, y })
        });

        if (!res.ok) {
            isPlayerTurn = true;
            updateStatusMessage();
            return;
        }

        gameState = await res.json();

        // PvC: 1〜1000ms のランダム遅延でCPUの"思考時間"を演出
        if (currentMode === 'pvc') {
            const delay = Math.floor(Math.random() * 1000) + 1;
            await new Promise(resolve => setTimeout(resolve, delay));
        }

        renderBoard(gameState, true);  // 新コマ（CPUの手）を落下アニメーションで表示
        updateUndoButton(gameState);

        if (gameState.game_over) {
            showResult(gameState.winner);
        } else {
            isPlayerTurn = true;
            updateStatusMessage();
        }
    } catch (err) {
        console.error('makeMove error:', err);
        isPlayerTurn = true;
        updateStatusMessage();
    }
}

// ===== ホバー演出 =====
renderer.domElement.addEventListener('mousemove', (event) => {
    if (!isPlayerTurn || !gameState || gameState.game_over) return;

    mouse.x = (event.clientX / window.innerWidth) * 2 - 1;
    mouse.y = -(event.clientY / window.innerHeight) * 2 + 1;

    raycaster.setFromCamera(mouse, camera);
    const intersects = raycaster.intersectObjects(colliders);

    // 既存ゴーストを削除
    if (ghostMesh) {
        scene.remove(ghostMesh);
        ghostMesh = null;
    }

    if (intersects.length > 0) {
        const { x, y } = intersects[0].object.userData;
        const z = getColumnHeight(x, y);
        if (z < 4) {
            // 現在のプレイヤー色に合わせてゴーストを表示
            const ghostColor = (gameState && gameState.current_player === 2) ? 0x4444ff : 0xff4444;
            const mat = new THREE.MeshStandardMaterial({ color: ghostColor, transparent: true, opacity: 0.3 });
            ghostMesh = new THREE.Mesh(sphereGeo, mat);
            ghostMesh.position.set(x, y, z);
            scene.add(ghostMesh);
        }
    }
});

// ===== リセット =====
async function resetGame() {
    document.getElementById('result-overlay').style.display = 'none';

    // ゴーストを削除
    if (ghostMesh) {
        scene.remove(ghostMesh);
        ghostMesh = null;
    }

    try {
        const res = await fetch('/reset', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                difficulty: currentDifficulty,
                mode: currentMode,
                first_player: currentFirstPlayer
            })
        });
        gameState = await res.json();
        lastState = null;           // リセット時は比較基準をクリア
        renderBoard(gameState);
        isPlayerTurn = true;
        updateStatusMessage();
        updateUndoButton(gameState);
    } catch (err) {
        console.error('resetGame error:', err);
    }
}

// ===== #16: 1手戻る =====
async function undoMove() {
    try {
        const res = await fetch('/undo', { method: 'POST' });
        if (!res.ok) return;
        gameState = await res.json();
        document.getElementById('result-overlay').style.display = 'none';
        lastState = null;           // アニメーション比較基準をリセット
        renderBoard(gameState, false);
        isPlayerTurn = true;
        updateStatusMessage();
        updateUndoButton(gameState);
    } catch (err) {
        console.error('undoMove error:', err);
    }
}
window.undoMove = undoMove;

// ===== モードボタン =====
document.querySelectorAll('.mode-btn').forEach(btn => {
    btn.addEventListener('click', () => {
        document.querySelectorAll('.mode-btn').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        currentMode = btn.dataset.mode;
        updateUI();
        resetGame();
    });
});

// ===== 先手・後手ボタン =====
document.querySelectorAll('.order-btn').forEach(btn => {
    btn.addEventListener('click', () => {
        document.querySelectorAll('.order-btn').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        currentFirstPlayer = parseInt(btn.dataset.order);
        resetGame();
    });
});

// ===== 難易度ボタン =====
document.querySelectorAll('.diff-btn').forEach(btn => {
    btn.addEventListener('click', () => {
        document.querySelectorAll('.diff-btn').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        currentDifficulty = btn.dataset.diff;
        resetGame();
    });
});

// ===== アニメーションループ =====
function animate() {
    requestAnimationFrame(animate);
    controls.update();

    // #1: コマの落下アニメーション（1フレームあたり 0.2 単位）
    if (fallingPieces.length > 0) {
        fallingPieces = fallingPieces.filter(fp => {
            fp.mesh.position.z -= 0.2;
            if (fp.mesh.position.z <= fp.targetZ) {
                fp.mesh.position.z = fp.targetZ;
                return false;
            }
            return true;
        });
    }

    // 勝利コマの点滅
    if (winPieceMeshes.length > 0) {
        const intensity = 0.4 + 0.4 * Math.sin(Date.now() / 250);
        winPieceMeshes.forEach(m => { m.material.emissiveIntensity = intensity; });
    }

    renderer.render(scene, camera);
}

// ===== 初期化 =====
async function init() {
    updateUI();
    try {
        const res = await fetch('/state');
        gameState = await res.json();
        renderBoard(gameState);
        updateStatusMessage();
        updateUndoButton(gameState);
    } catch (err) {
        console.error('init error:', err);
    }
    animate();
}

// ===== ウィンドウリサイズ対応 =====
window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
});

// ===== イベント登録と起動 =====
// ESモジュールスコープ外から呼べるよう window に公開（HTML の onclick 用）
window.resetGame = resetGame;

document.getElementById('reset-btn').addEventListener('click', resetGame);
document.getElementById('undo-btn').addEventListener('click', undoMove);
init();

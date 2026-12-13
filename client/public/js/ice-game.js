const HIGH_SCORE_KEY = "urkallan_ice_highscore_v1";
const MUTE_KEY = "urkallan_ice_muted_v1";
const GLASS = "public/assets/glass.png";

const ITEMS = [
    { emoji: "🧊", points: 1, weight: 48 },
    { emoji: "🍋", points: 2, weight: 22 },
    { emoji: "🍒", points: 3, weight: 12 },
    { emoji: "✨", points: 5, weight: 5 },
    { emoji: "💧", points: -1, weight: 13, water: true },
];

function createSoundEffects() {
    let ctx = null;
    let muted = localStorage.getItem(MUTE_KEY) === "1";

    function getContext() {
        if (muted) return null;
        if (!ctx) {
            const AudioCtx = window.AudioContext || window.webkitAudioContext;
            if (AudioCtx) ctx = new AudioCtx();
        }
        if (ctx?.state === "suspended") ctx.resume().catch(() => {});
        return ctx;
    }

    function tone(freq, endFreq, duration, type = "sine", gainValue = 0.14, delay = 0) {
        const audio = getContext();
        if (!audio) return;
        const now = audio.currentTime + delay;
        const osc = audio.createOscillator();
        const gain = audio.createGain();
        osc.type = type;
        osc.frequency.setValueAtTime(freq, now);
        osc.frequency.exponentialRampToValueAtTime(endFreq, now + duration);
        gain.gain.setValueAtTime(gainValue, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
        osc.connect(gain);
        gain.connect(audio.destination);
        osc.start(now);
        osc.stop(now + duration);
    }

    return {
        get muted() {
            return muted;
        },
        toggleMute() {
            muted = !muted;
            localStorage.setItem(MUTE_KEY, muted ? "1" : "0");
            return muted;
        },
        catchGood(points) {
            if (points >= 5) {
                tone(880, 1175, 0.08, "triangle", 0.15, 0);
                tone(1175, 1568, 0.12, "triangle", 0.15, 0.06);
            } else {
                tone(1250, 1850, 0.07, "sine", 0.13, 0);
            }
        },
        catchWater() {
            tone(300, 95, 0.22, "sawtooth", 0.14, 0);
        },
        miss() {
            tone(175, 110, 0.1, "triangle", 0.11, 0);
        },
        close() {
            ctx?.close().catch(() => {});
            ctx = null;
        },
    };
}

export function openIceGame() {
    if (document.querySelector(".ice-game-backdrop")) return;

    const sfx = createSoundEffects();
    const backdrop = document.createElement("div");
    backdrop.className = "ice-game-backdrop";
    backdrop.setAttribute("role", "presentation");
    backdrop.innerHTML = `
        <section class="ice-game-card" role="dialog" aria-modal="true" aria-label="Fånga Isbitarna">
            <div class="ice-game-top">
                <span>Poäng<strong data-score>0</strong></span>
                <span>Rekord<strong data-record>0</strong></span>
                <span>Liv<strong data-lives>❤️❤️❤️</strong></span>
            </div>
            <div class="ice-game-controls" style="position:absolute;top:10px;right:12px;z-index:2;display:flex;gap:6px;">
                <button class="ice-game-mute btn btn-secondary" type="button" data-mute aria-label="${sfx.muted ? "Slå på ljud" : "Stäng av ljud"}" style="width:38px;min-height:38px;padding:0;border-radius:50%;font-size:17px;line-height:1;cursor:pointer;">${sfx.muted ? "🔇" : "🔊"}</button>
                <button class="ice-game-close btn btn-secondary" type="button" aria-label="Stäng" style="position:static;">×</button>
            </div>
            <canvas class="ice-game-canvas" aria-label="Spelplan. Dra eller använd piltangenterna för att flytta glaset."></canvas>
            <div class="ice-game-over" data-start>
                <h2>Fånga Isbitarna</h2>
                <p>🧊 🍋 🍒 ✨ ger poäng</p>
                <p>💧  ger straff</p>
                <div class="ice-game-actions">
                    <button class="btn btn-primary" type="button" data-play>Starta</button>
                </div>
            </div>
            <div class="ice-game-over" data-gameover hidden>
                <h2>Spelet är slut</h2>
                <p data-final></p>
                <span class="ice-record" data-new-record hidden>Nytt rekord!</span>
                <div class="ice-game-actions">
                    <button class="btn btn-primary" type="button" data-replay>Spela igen</button>
                    <button class="btn btn-secondary" type="button" data-close>Stäng</button>
                </div>
            </div>
        </section>`;
    document.body.append(backdrop);

    const canvas = backdrop.querySelector("canvas");
    const ctx = canvas.getContext("2d");
    const scoreEl = backdrop.querySelector("[data-score]");
    const recordEl = backdrop.querySelector("[data-record]");
    const livesEl = backdrop.querySelector("[data-lives]");
    const startOverlay = backdrop.querySelector("[data-start]");
    const gameOver = backdrop.querySelector("[data-gameover]");
    const muteBtn = backdrop.querySelector("[data-mute]");
    const glass = new Image();
    glass.src = GLASS;

    let score = 0;
    let lives = 3;
    let highScore = Number(localStorage.getItem(HIGH_SCORE_KEY)) || 0;
    let newRecord = false;
    let items = [];
    let popups = [];
    let keys = new Set();
    let playerX = 0;
    let targetX = 0;
    let lastSpawn = 0;
    let lastTime = 0;
    let animationFrame = 0;
    let shake = 0;
    let closed = false;
    let started = false;
    let size = { width: 0, height: 0 };

    recordEl.textContent = highScore;

    function resize() {
        const rect = canvas.getBoundingClientRect();
        const ratio = Math.max(1, window.devicePixelRatio || 1);
        size = { width: rect.width, height: rect.height };
        canvas.width = Math.round(rect.width * ratio);
        canvas.height = Math.round(rect.height * ratio);
        ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
        playerX = Math.max(30, Math.min(rect.width - 30, playerX || rect.width / 2));
        targetX = playerX;
    }

    function startGame() {
        if (started) return;
        started = true;
        startOverlay.hidden = true;
        lastSpawn = performance.now();
        lastTime = performance.now();
    }

    function toggleMute() {
        const isMuted = sfx.toggleMute();
        muteBtn.textContent = isMuted ? "🔇" : "🔊";
        muteBtn.setAttribute("aria-label", isMuted ? "Slå på ljud" : "Stäng av ljud");
    }

    function close() {
        if (closed) return;
        closed = true;
        cancelAnimationFrame(animationFrame);
        sfx.close();
        window.removeEventListener("resize", resize);
        window.removeEventListener("keydown", onKeyDown);
        window.removeEventListener("keyup", onKeyUp);
        backdrop.removeEventListener("pointerdown", onPointerDown);
        backdrop.removeEventListener("pointermove", onPointerMove);
        backdrop.querySelector(".ice-game-close").removeEventListener("click", close);
        backdrop.querySelector("[data-close]").removeEventListener("click", close);
        backdrop.querySelector("[data-replay]").removeEventListener("click", replay);
        backdrop.querySelector("[data-play]").removeEventListener("click", startGame);
        muteBtn.removeEventListener("click", toggleMute);
        backdrop.remove();
    }

    function onKeyDown(event) {
        if (event.key === "Escape") {
            event.preventDefault();
            close();
            return;
        }
        const key = event.key.toLowerCase();
        if (["arrowleft", "arrowright", "a", "d"].includes(key)) {
            event.preventDefault();
            if (!started) startGame();
            keys.add(key);
        }
    }

    function onKeyUp(event) {
        keys.delete(event.key.toLowerCase());
    }

    function moveToPointer(event) {
        const rect = canvas.getBoundingClientRect();
        targetX = Math.max(24, Math.min(size.width - 24, event.clientX - rect.left));
    }

    function onPointerDown(event) {
        if (canvas.contains(event.target)) {
            if (!started) startGame();
            canvas.setPointerCapture?.(event.pointerId);
            moveToPointer(event);
        } else if (event.target === backdrop) {
            close();
        }
    }

    function onPointerMove(event) {
        if (event.buttons || event.pointerType === "touch") moveToPointer(event);
    }

    function spawnItem() {
        const waterChance = Math.min(24, 13 + Math.floor(score / 8));
        let roll = Math.random() * 100;
        const isWater = roll < waterChance;
        let item;

        if (isWater) {
            item = ITEMS[4];
        } else {
            roll = (roll - waterChance) * 100 / (100 - waterChance);
            let weight = 0;
            item = ITEMS.slice(0, 4).find(candidate => {
                weight += candidate.weight;
                return weight >= roll;
            }) || ITEMS[0];
        }

        const x = 20 + Math.random() * (size.width - 40);
        const waterTooClose = isWater && items.some(other => other.water && Math.abs(other.x - x) < 74);
        if (waterTooClose) return;

        items.push({
            ...item,
            x,
            y: -25,
            speed: 115 + Math.min(190, score * 2) + Math.random() * 40,
        });
    }

    function loseLife(x, y, isWater) {
        if (lives <= 0) return;
        lives = Math.max(0, lives - 1);
        livesEl.textContent = "❤️".repeat(lives) + "🖤".repeat(3 - lives);
        if (isWater) {
            sfx.catchWater();
            popups.push({ x, y, text: "Utspädd!", life: 1.1, bad: true });
            shake = 4;
        } else {
            sfx.miss();
            popups.push({ x, y, text: "Miss!", life: 0.8, bad: true });
        }
    }

    function catchItem(item, y) {
        if (item.water) {
            loseLife(playerX, y, true);
            return;
        }

        sfx.catchGood(item.points);
        score += item.points;
        scoreEl.textContent = score;
        popups.push({ x: playerX, y, text: `+${item.points}`, life: 0.8 });

        if (score > highScore) {
            newRecord = true;
            highScore = score;
            localStorage.setItem(HIGH_SCORE_KEY, String(highScore));
            recordEl.textContent = highScore;
        }
    }

    function drawItem(item) {
        ctx.save();
        ctx.globalAlpha = 1;
        ctx.fillStyle = "#ffffff";
        ctx.font = "34px Apple Color Emoji, Segoe UI Emoji, sans-serif";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(item.emoji, item.x, item.y);
        ctx.restore();
    }

    function drawGlass(height) {
        if (glass.complete && glass.naturalWidth) {
            ctx.drawImage(glass, playerX - 28, height - 68, 56, 58);
            return;
        }
        ctx.strokeStyle = "#f7e29c";
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(playerX - 26, height - 58);
        ctx.lineTo(playerX - 20, height - 20);
        ctx.lineTo(playerX + 20, height - 20);
        ctx.lineTo(playerX + 26, height - 58);
        ctx.stroke();
    }

    function drawPopups(delta) {
        popups = popups.filter(popup => popup.life > 0);
        for (const popup of popups) {
            popup.life -= delta;
            ctx.globalAlpha = Math.max(0, popup.life);
            ctx.fillStyle = popup.bad ? "#ffd1bd" : "#fff0b7";
            ctx.font = "600 17px Inter, sans-serif";
            ctx.textAlign = "center";
            ctx.fillText(popup.text, popup.x, popup.y - (1 - popup.life) * 30);
        }
        ctx.globalAlpha = 1;
    }

    function finishGame() {
        gameOver.hidden = false;
        backdrop.querySelector("[data-final]").textContent = `Du fick ${score} poäng`;
        backdrop.querySelector("[data-new-record]").hidden = !newRecord;
    }

    function loop(now) {
        if (closed || lives <= 0) return;

        const delta = Math.min(0.04, (now - lastTime) / 1000 || 0);
        const { width, height } = size;
        lastTime = now;

        const speed = 360;
        if (keys.has("arrowleft") || keys.has("a")) targetX -= speed * delta;
        if (keys.has("arrowright") || keys.has("d")) targetX += speed * delta;
        targetX = Math.max(26, Math.min(width - 26, targetX));
        playerX += (targetX - playerX) * Math.min(1, delta * 14);

        ctx.save();
        if (shake > 0) {
            ctx.translate((Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake);
            shake = Math.max(0, shake - 35 * delta);
        }
        ctx.clearRect(-10, -10, width + 20, height + 20);

        ctx.fillStyle = "rgba(255, 244, 218, 0.12)";
        for (let index = 0; index < 5; index += 1) {
            ctx.beginPath();
            ctx.arc((index * 91 + now * 0.015) % width, (index * 133) % height, 2, 0, Math.PI * 2);
            ctx.fill();
        }

        if (started) {
            const spawnInterval = Math.max(380, 850 - score * 7);
            if (now - lastSpawn > spawnInterval) {
                spawnItem();
                lastSpawn = now;
            }

            for (let index = items.length - 1; index >= 0; index -= 1) {
                const item = items[index];
                item.y += item.speed * delta;
                drawItem(item);

                const reachedCatcher = item.y >= height - 72 && item.y <= height - 25;
                if (reachedCatcher && Math.abs(item.x - playerX) < 36) {
                    items.splice(index, 1);
                    catchItem(item, height - 86);
                } else if (item.y > height + 30) {
                    items.splice(index, 1);
                    if (item.water) {
                        popups.push({
                            x: item.x,
                            y: height - 86,
                            text: "Snyggt, inget vatten!",
                            life: 1.1,
                        });
                    } else {
                        loseLife(item.x, height - 86, false);
                    }
                }
            }
        }

        drawGlass(height);
        drawPopups(delta);
        ctx.restore();

        if (lives <= 0) {
            finishGame();
            return;
        }
        animationFrame = requestAnimationFrame(loop);
    }

    function replay() {
        score = 0;
        lives = 3;
        newRecord = false;
        items = [];
        popups = [];
        started = true;
        lastSpawn = performance.now();
        lastTime = performance.now();
        gameOver.hidden = true;
        startOverlay.hidden = true;
        scoreEl.textContent = "0";
        livesEl.textContent = "❤️❤️❤️";
        animationFrame = requestAnimationFrame(loop);
    }

    window.addEventListener("resize", resize);
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    backdrop.addEventListener("pointerdown", onPointerDown);
    backdrop.addEventListener("pointermove", onPointerMove);
    backdrop.querySelector(".ice-game-close").addEventListener("click", close);
    backdrop.querySelector("[data-close]").addEventListener("click", close);
    backdrop.querySelector("[data-replay]").addEventListener("click", replay);
    backdrop.querySelector("[data-play]").addEventListener("click", startGame);
    muteBtn.addEventListener("click", toggleMute);

    resize();
    lastTime = performance.now();
    animationFrame = requestAnimationFrame(loop);
    backdrop.querySelector("[data-play]").focus();
}
const sampleTeam = [
    'Theo', 'Jasper', 'Lucas', 'Kaiden', 'Henry', 'Liam',
    'George', 'Talon', 'Nathan', 'Jackson', 'Connor'
].map((name, index) => ({ name, number: index + 1 }));

const soundersTeam = [
    { name: 'Frei', number: 24 },
    { name: 'Roldan', number: 7 },
    { name: 'Morris', number: 13 },
    { name: 'Lodeiro', number: 10 },
    { name: 'Ruidiaz', number: 9 },
    { name: 'Nouhou', number: 5 },
    { name: 'Arreaga', number: 3 },
    { name: 'João Paulo', number: 6 },
    { name: 'Atencio', number: 84 },
    { name: 'C. Roldan', number: 16 },
    { name: 'Rusnák', number: 11 }
];

function makePlayer(id, name, number, joinedAt = 0) {
    return {
        id, name, number,
        currentStatus: 'Started Out',
        totalTimeIn: 0,
        totalTimeOut: 0,
        lastSubbedInTime: 0,
        lastSubbedOutTime: joinedAt
    };
}

function formatTime(seconds) {
    return Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0');
}

// Only completed shifts are stored. Use the same totals for sorting, display and substitutions.
function playerTimes(player, elapsed) {
    const playing = player.currentStatus === 'playing';
    const since = playing ? player.lastSubbedInTime : player.lastSubbedOutTime;
    const current = Math.max(0, elapsed - since);
    return {
        playing, since, current,
        totalIn: player.totalTimeIn + (playing ? current : 0),
        totalOut: player.totalTimeOut + (playing ? 0 : current)
    };
}

class GameState {
    constructor(team = sampleTeam) {
        this.players = team.map(({ id, name, number }, i) => makePlayer(id ?? i + 1, name, number));
        this.startTime = null;
        this.pauseTime = null;
    }

    get isRunning() {
        return this.startTime !== null && this.pauseTime === null;
    }

    elapsedMs(now = Date.now()) {
        if (this.startTime === null) return 0;
        return Math.max(0, (this.pauseTime ?? now) - this.startTime);
    }

    get elapsedSeconds() {
        return Math.floor(this.elapsedMs() / 1000);
    }

    toggleClock() {
        const now = Date.now();
        if (this.isRunning) {
            this.pauseTime = now;
        } else {
            // Shift the start by the entire break, even when the display still reads 0:00.
            this.startTime = now - this.elapsedMs(now);
            this.pauseTime = null;
        }
    }

    addPlayer(name) {
        const id = Math.max(0, ...this.players.map(player => player.id)) + 1;
        this.players.push(makePlayer(id, name, id, this.elapsedSeconds));
    }

    substitute(player) {
        const elapsed = this.elapsedSeconds;
        const { playing, totalIn, totalOut } = playerTimes(player, elapsed);
        player.totalTimeIn = totalIn;
        player.totalTimeOut = totalOut;
        player.currentStatus = playing ? 'bench' : 'playing';
        if (playing) player.lastSubbedOutTime = elapsed;
        else player.lastSubbedInTime = elapsed;
    }
}

function restorePlayers(players) {
    if (!Array.isArray(players)) throw new Error('Invalid roster');
    const ids = new Set();
    return players.map(player => {
        if (typeof player?.name !== 'string') throw new Error('Invalid player');
        // Older versions sometimes assigned the same ID to two different players.
        let id = player.id;
        if (!Number.isSafeInteger(id) || id < 1 || ids.has(id)) {
            id = 1;
            while (ids.has(id)) id++;
        }
        ids.add(id);
        const restored = makePlayer(id, player.name, player.number);
        if (player.currentStatus === 'playing' || player.currentStatus === 'bench') {
            restored.currentStatus = player.currentStatus;
        }
        for (const key of ['totalTimeIn', 'totalTimeOut', 'lastSubbedInTime', 'lastSubbedOutTime']) {
            if (Number.isSafeInteger(player[key]) && player[key] >= 0) restored[key] = player[key];
        }
        return restored;
    });
}

function loadGame() {
    const game = new GameState();
    try {
        const players = localStorage.getItem('players');
        if (players === null) return game;
        game.players = restorePlayers(JSON.parse(players));

        const start = Number(localStorage.getItem('startTime'));
        const pause = Number(localStorage.getItem('pauseTime'));
        const elapsed = Number(localStorage.getItem('elapsedTime'));
        if (Number.isSafeInteger(start) && start > 0 && start <= Date.now()) {
            if (localStorage.getItem('isRunning') === 'true') {
                game.startTime = start;
                return game;
            }
            if (Number.isSafeInteger(pause) && pause >= start) {
                game.startTime = start;
                game.pauseTime = pause;
                return game;
            }
        }
        // A missing timestamp should never start a game at the Unix epoch.
        if (Number.isSafeInteger(elapsed) && elapsed > 0) {
            game.pauseTime = Date.now();
            game.startTime = game.pauseTime - elapsed * 1000;
        }
    } catch {
        document.querySelector('#storageMessage').textContent =
            'Could not load the saved game. Using the sample team.';
    }
    return game;
}

function saveGame(game) {
    try {
        localStorage.setItem('players', JSON.stringify(game.players));
        localStorage.setItem('isRunning', game.isRunning);
        localStorage.setItem('startTime', game.startTime);
        localStorage.setItem('pauseTime', game.pauseTime);
        localStorage.setItem('elapsedTime', game.elapsedSeconds);
        document.querySelector('#storageMessage').textContent = '';
    } catch {
        document.querySelector('#storageMessage').textContent =
            'Could not save this game. Keep this tab open to continue playing.';
    }
}

function deleteSavedGame() {
    try {
        // Other GitHub Pages apps share this origin.
        for (const key of ['players', 'isRunning', 'startTime', 'pauseTime', 'elapsedTime',
            'gameHalf', 'savedPlayers', 'savedTeam']) {
            localStorage.removeItem(key);
        }
        document.querySelector('#storageMessage').textContent = '';
    } catch {
        document.querySelector('#storageMessage').textContent = 'Could not delete the saved game.';
    }
}

class GameUI {
    constructor(game) {
        this.game = game;
        this.list = document.querySelector('#playerRows');
        this.template = document.querySelector('#playerRow');
        this.clock = document.querySelector('#startStopBtn');
        this.nameInput = document.querySelector('#playerNameInput');
        this.bindEvents();
        this.renderRoster();
    }

    bindEvents() {
        this.clock.addEventListener('click', () => {
            this.game.toggleClock();
            saveGame(this.game);
            this.renderGame();
        });
        document.querySelector('#addPlayerForm').addEventListener('submit', event => {
            event.preventDefault();
            const name = this.nameInput.value.trim();
            if (!name) {
                alert('Please fill in the name.');
                return;
            }
            this.game.addPlayer(name);
            this.nameInput.value = '';
            saveGame(this.game);
            this.renderRoster();
        });

        document.querySelector('#resetGameBtn').addEventListener('click', () =>
            this.reset(this.game.players, 'Keep the team, reset all timers to 0:00 and pause the game?'));
        document.querySelector('#resetSoundersBtn').addEventListener('click', () =>
            this.reset(soundersTeam, 'Load the Sounders, reset all timers to 0:00 and pause the game?'));
        document.querySelector('#resetSampleTeamBtn').addEventListener('click', () =>
            this.reset(sampleTeam, 'Load the sample team, reset all timers to 0:00 and pause the game?'));
        document.querySelector('#deleteAllDataBtn').addEventListener('click', () => {
            if (!confirm('Delete all saved PlayerSub data and return to the sample team?')) return;
            deleteSavedGame();
            this.game = new GameState();
            this.renderRoster();
        });
    }

    reset(team, message) {
        if (!confirm(message)) return;
        this.game = new GameState(team);
        saveGame(this.game);
        this.renderRoster();
    }

    editPlayer(player) {
        const name = prompt('Enter a new name for the player (leave blank to delete):', player.name);
        if (name === null) return;
        if (name.trim()) player.name = name.trim();
        else this.game.players = this.game.players.filter(p => p !== player);
        saveGame(this.game);
        this.renderRoster();
    }

    createRow(player) {
        const row = this.template.content.firstElementChild.cloneNode(true);
        row.id = 'player-' + player.id;
        row.querySelector('.player-name').textContent = player.name;
        const edit = row.querySelector('.name');
        edit.setAttribute('aria-label', 'Edit ' + player.name);
        edit.addEventListener('click', () => this.editPlayer(player));
        const button = row.querySelector('.small-button');
        button.addEventListener('click', () => {
            this.game.substitute(player);
            saveGame(this.game);
            this.renderGame();
            const feedback = player.currentStatus === 'playing' ? 'subbing-in' : 'subbing-out';
            row.classList.remove('subbing-in', 'subbing-out');
            row.classList.add(feedback);
            setTimeout(() => row.classList.remove(feedback), 600);
        });
        return { player, row, button };
    }

    renderRoster() {
        this.rows = this.game.players.map(player => this.createRow(player));
        this.list.replaceChildren(...this.rows.map(({ row }) => row));
        this.renderGame();
    }

    renderGame() {
        const running = this.game.isRunning;
        this.clock.textContent = running ? '❚❚' : '►';
        this.clock.setAttribute('aria-label', running ? 'Pause game' : 'Start game');
        this.clock.classList.toggle('running', running);

        const elapsed = this.game.elapsedSeconds;
        let playingCount = 0;
        for (const { player, row, button } of this.rows) {
            const { playing, since } = playerTimes(player, elapsed);
            if (playing) playingCount++;
            row.classList.toggle('playing', playing);
            row.classList.toggle('bench', !playing);
            button.textContent = playing ? '❚❚' : '►';
            button.setAttribute('aria-label', (playing ? 'Sub out ' : 'Sub in ') + player.name);
            row.querySelector('.status').textContent = player.currentStatus === 'Started Out'
                ? 'Started Out' : (playing ? 'In @ ' : 'Out @ ') + formatTime(since);
        }
        document.querySelector('#playingCount').textContent = playingCount + ' playing';
        document.querySelector('#benchCount').textContent = (this.rows.length - playingCount) + ' on bench';
        clearTimeout(this.timer);
        this.renderTimers();
    }

    renderTimers() {
        const ms = this.game.elapsedMs();
        const elapsed = Math.floor(ms / 1000);
        document.querySelector('#elapsedTime').textContent = formatTime(elapsed);
        for (const item of this.rows) {
            const { current, totalIn, totalOut } = playerTimes(item.player, elapsed);
            item.totalIn = totalIn;
            item.row.querySelector('.timer').textContent = formatTime(current);
            item.row.querySelector('.total-in').textContent = formatTime(totalIn);
            item.row.querySelector('.total-out').textContent = formatTime(totalOut);
        }

        // Inserting a moved row can blur a focused substitution button.
        const focused = document.activeElement;
        this.rows.sort((a, b) => a.totalIn - b.totalIn);
        this.rows.forEach(({ row }, index) => {
            const atIndex = this.list.children[index];
            if (row !== atIndex) this.list.insertBefore(row, atIndex);
        });

        if (focused !== document.activeElement && this.list.contains(focused)) {
            focused.focus({ preventScroll: true });
        }

        if (this.game.isRunning) {
            this.timer = setTimeout(() => this.renderTimers(), 1000 - ms % 1000);
        }
    }
}

new GameUI(loadGame());

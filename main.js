// 本地打开时，在同一标签页的不同网页间保留选择。
function readState(key, fallback) {
    try {
        if (location.protocol !== "http:" && location.protocol !== "https:" && window.name.startsWith(key + ":")) {
            return JSON.parse(window.name.slice(key.length + 1));
        }
        return JSON.parse(localStorage.getItem(key)) ?? fallback;
    } catch {
        return fallback;
    }
}

function saveState(key, value) {
    const data = JSON.stringify(value);
    if (!["http:", "https:"].includes(location.protocol)) window.name = key + ":" + data;
    try {
        localStorage.setItem(key, data);
    } catch {
        // 隐私模式可能限制本地存储。
    }
}

const $ = selector => document.querySelector(selector);
const songs = [
    { name: "落日余温", artist: "Ember Tide", root: 48, chords: [0, 7, 9, 5], beat: 0.5 },
    { name: "蓝调夜航", artist: "Blue Hours", root: 45, chords: [9, 5, 0, 7], beat: 0.625 },
    { name: "雨后森林", artist: "Moss & Pine", root: 50, chords: [5, 7, 4, 9], beat: 0.375 },
    { name: "午后手冲", artist: "Little Room", root: 46, chords: [0, 4, 5, 7], beat: 0.6 },
    { name: "星河漫游", artist: "Night Lines", root: 43, chords: [5, 9, 0, 7], beat: 0.75 },
    { name: "山间薄雾", artist: "North Ridge", root: 47, chords: [4, 5, 0, 9], beat: 0.48 }
];

const covers = ["sunset", "ocean", "forest", "coffee", "stars", "mountains"];
const tags = ["放松", "夜晚", "专注", "专注", "夜晚", "放松"];
const stories = [
    "夕阳快落下去了，窗户上还留着一小块金色。让低音慢慢铺开，陪你走完回家的最后一段路。",
    "夜航的船离开港口，岸上的灯光一点点后退。几组轻快的分解和弦，和水面的波纹一起摇晃。",
    "雨刚停，树叶上的水滴还在往下落。明亮的高音在和弦间穿梭，适合翻开书的那几分钟。",
    "水壶冒起白汽，咖啡一滴一滴落进杯底。把手机翻过来，让桌面上只剩手头这一件事。",
    "凌晨的窗外只剩几扇亮着的窗。放慢节拍，听每个长音是怎么消失在夜色里的。",
    "山腰的云压得很低，远处的树只剩轮廓。旋律在几个音之间来回，像一段没有岔路的散步。"
];
const state = readState("islandPlayer", { favorites: readState("islandStars", []), index: 0 });
const selected = Math.max(0, Math.min(5, Number(location.hash.slice(1)) || 0)) | 0;
let current = $("#portrait") ? selected : state.index;
let favorites = state.favorites;
let context, source, startTime, frame;
let position = 0;
let category = "全部";
let collection = false;
const playIcon = $("#play").innerHTML;

function save() {
    saveState("islandPlayer", { favorites, index: current });
}

// 生成一段带和弦、低音和旋律的立体声试听曲。
function compose(song) {
    const rate = 22050;
    const buffer = context.createBuffer(2, 60 * rate, rate);
    const left = buffer.getChannelData(0);
    const right = buffer.getChannelData(1);

    function note(time, key, gain, length, pan) {
        const step = 2 * Math.PI * 440 * Math.pow(2, (key - 69) / 12) / rate;
        const first = Math.floor(time * rate);
        const end = Math.min(length * rate, left.length - first);
        for (let i = 0; i < end; i++) {
            const phase = i * step;
            const env = Math.min(1, i / 400) * Math.exp(-5 * i / end) * Math.min(1, (end - i) / 500);
            const sound = gain * env * (Math.sin(phase) + 0.22 * Math.sin(phase * 2.002));
            left[first + i] += sound * (1 - pan);
            right[first + i] += sound * (1 + pan);
        }
    }

    const patterns = [[0, 2, 3, 1, 2, 1, 3, 2], [2, 1, 0, 1, 3, 1, 2, 0], [3, 2, 1, 2, 0, 1, 2, 1]];
    for (let bar = 0; bar * 4 * song.beat < 60; bar++) {
        const t = bar * 4 * song.beat;
        const offset = song.chords[bar % 4];
        const root = song.root + offset;
        const chord = [0, offset === 4 || offset === 9 ? 3 : 4, 7, 12];
        note(t, root - 12, 0.22, 4 * song.beat, 0);
        chord.forEach((n, i) => note(t + 0.03 * i, root + n, 0.075, 3, 0.15 * i - 0.25));
        patterns[current % patterns.length].forEach((n, i) => {
            if ((i + bar) % 5 !== 4) {
                note(t + i * song.beat / 2, root + chord[n] + 12, 0.105, 1.3, i % 2 ? -0.25 : 0.25);
            }
        });
    }
    return buffer;
}

function update() {
    if (source) {
        position = Math.min(60, context.currentTime - startTime);
        frame = requestAnimationFrame(update);
    }
    $("#seek").value = position;
    $(".times span").textContent = Math.floor(position / 60) + ":" + String(Math.floor(position % 60)).padStart(2, "0");
}

function pause() {
    if (source) {
        position = context.currentTime - startTime;
        source.onended = null;
        source.stop();
        source = null;
    }
    cancelAnimationFrame(frame);
    $("#play").innerHTML = playIcon;
    $("#play").setAttribute("aria-label", "播放");
    if ($("#listen")) $("#listen span").textContent = position ? "继续试听" : "立即试听";
}

function play() {
    context = context || new AudioContext();
    context.resume();
    const song = songs[current];
    song.buffer = song.buffer || compose(song);
    if (position >= 60) position = 0;
    source = context.createBufferSource();
    source.buffer = song.buffer;
    source.connect(context.destination);
    startTime = context.currentTime - position;
    source.start(0, position);
    source.onended = () => advance(1);
    $("#play").innerHTML = '<svg width="24" height="24" fill="currentColor"><path d="M5 4h5v16H5zm9 0h5v16h-5z"/></svg>';
    $("#play").setAttribute("aria-label", "暂停");
    if ($("#listen")) $("#listen span").textContent = "暂停试听";
    update();
}

function cover(i) {
    return "image/" + covers[i] + ".svg";
}

function advance(step) {
    const list = collection && favorites.length ? favorites : songs.map((song, i) => i);
    const next = (list.indexOf(current) + step + list.length) % list.length;
    choose(list[next]);
}

function choose(i) {
    pause();
    position = 0;
    current = i;
    save();
    render();
    play();
}

function star(i) {
    favorites = favorites.includes(i) ? favorites.filter(n => n !== i) : [i, ...favorites];
    save();
    render();
}

function card(i) {
    const song = songs[i];
    const liked = favorites.includes(i);
    const article = document.createElement("article");
    article.innerHTML = `
        <a class="album-picture" href="song.html#${i}">
            <img src="${cover(i)}" alt="${song.name} 封面">
        </a>
        <div class="album-info">
            <div>
                <a href="song.html#${i}">${song.name}</a>
                <small>${song.artist} · ${tags[i]}</small>
            </div>
            <button class="heart" aria-pressed="${liked}" aria-label="${liked ? "取消收藏" : "收藏"}${song.name}">${liked ? "♥" : "♡"}</button>
            <button class="quick" aria-label="播放${song.name}">▶</button>
        </div>`;
    article.querySelector(".heart").onclick = () => star(i);
    article.querySelector(".quick").onclick = () => {
        collection = !!$("#saved");
        choose(i);
        if ($("#home")) $("#player").scrollIntoView({ block: "center" });
    };
    return article;
}

function render() {
    $("#song").textContent = songs[current].name;
    $("#artist").textContent = songs[current].artist;
    $(".now .cover").src = cover(current);
    $("#art").href = "song.html#" + current;
    $("#like").setAttribute("aria-pressed", favorites.includes(current));
    let list = songs.map((song, i) => i);
    if ($("#home")) list = list.slice(0, 3);
    if ($("#query")) {
        const term = $("#query").value.trim().toLowerCase();
        list = list.filter(i => (category === "全部" || tags[i] === category) &&
            (songs[i].name + songs[i].artist).toLowerCase().includes(term));
    }
    if ($("#portrait")) {
        $("#portrait").src = cover(selected);
        $("#name").textContent = songs[selected].name;
        $("#by").textContent = songs[selected].artist + "　/　" + tags[selected] + "　/　01:00";
        $("#story").textContent = stories[selected];
        $("#hear").onclick = () => choose(selected);
        $("#star").textContent = favorites.includes(selected) ? "♥ 已收藏" : "♡ 收藏";
        $("#star").onclick = () => star(selected);
        document.title = songs[selected].name + " · 声屿音乐";
        list = [1, 2, 3].map(n => (selected + n) % songs.length);
    }
    if ($("#saved")) {
        list = favorites;
        $("#count").textContent = "共 " + list.length + " 首";
        $("#playAll").hidden = !list.length;
        $("#playAll").onclick = () => {
            collection = true;
            choose(favorites[0]);
        };
    }
    const target = $("#tracks") || $("#saved");
    target.replaceChildren(...list.map(card));
    if (!list.length) target.innerHTML = $("#saved")
        ? '<p>还没有收藏，点歌曲旁的 ♡ 就能保存。<br><a href="discover.html">去精选音乐看看 →</a></p>'
        : "<p>没有匹配的歌曲，试试别的关键词。</p>";
}

if ($("#query")) {
    $("#query").oninput = render;
    document.querySelectorAll(".filters button").forEach((button, i, buttons) => {
        button.onclick = () => {
            category = button.textContent;
            buttons.forEach(item => item.setAttribute("aria-pressed", button === item));
            render();
        };
    });
}

$("#like").onclick = () => star(current);

$("#seek").oninput = event => {
    const resume = !!source;
    pause();
    position = Number(event.target.value);
    if (resume) play();
    else update();
};

$("#play").onclick = () => source ? pause() : play();
if ($("#listen")) $("#listen").onclick = $("#play").onclick;
$("#prev").onclick = () => advance(-1);
$("#next").onclick = () => advance(1);
window.addEventListener("hashchange", () => location.reload());
window.addEventListener("pageshow", () => {
    favorites = readState("islandPlayer", { favorites }).favorites;
    render();
});
render();

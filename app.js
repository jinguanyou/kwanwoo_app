const topics = [
  {
    key: "china-economy",
    label: "중국 경제",
    query: '("China economy" OR 中国经济 OR 중국 경제)',
  },
  {
    key: "us-china-tariff",
    label: "미중 관세",
    query: '("US China tariff" OR 中美关税 OR 미중 관세)',
  },
  {
    key: "solar",
    label: "태양광",
    query: '(solar industry OR 光伏 OR 태양광 산업)',
  },
  {
    key: "separator",
    label: "분리막",
    query: '(battery separator OR 隔膜 电池 OR 배터리 분리막)',
  },
  {
    key: "beverage",
    label: "음료",
    query: '(beverage market OR 饮料市场 OR 음료 시장)',
  },
  {
    key: "real-estate",
    label: "부동산 시장",
    query: '(real estate market OR 房地产市场 OR 부동산 시장)',
  },
];

const languageMarkets = [
  { tag: "EN", market: "en-US", qSuffix: "(Reuters OR Bloomberg OR CNBC OR FT OR WSJ)" },
  { tag: "ZH", market: "zh-CN", qSuffix: "(新浪财经 OR 财新 OR 证券时报 OR 第一财经)" },
  { tag: "KO", market: "ko-KR", qSuffix: "(연합뉴스 OR 한국경제 OR 매일경제 OR 서울경제)" },
];

const todayEl = document.getElementById("today");
const statusEl = document.getElementById("status");
const topicButtonsEl = document.getElementById("topicButtons");
const currentTopicTitleEl = document.getElementById("currentTopicTitle");
const articleContainerEl = document.getElementById("articleContainer");
const cardTemplate = document.getElementById("cardTemplate");
const refreshBtn = document.getElementById("refreshBtn");

const translationCache = new Map();
let activeTopicKey = topics[0].key;

todayEl.textContent = `기준일: ${new Date().toLocaleDateString("ko-KR", {
  year: "numeric",
  month: "long",
  day: "numeric",
  weekday: "long",
})}`;

function buildButtons() {
  topics.forEach((topic) => {
    const btn = document.createElement("button");
    btn.className = "topic-btn";
    btn.textContent = topic.label;
    btn.dataset.key = topic.key;
    btn.onclick = () => {
      activeTopicKey = topic.key;
      setActiveButton();
      loadTopic(topic);
    };
    topicButtonsEl.appendChild(btn);
  });
  setActiveButton();
}

function setActiveButton() {
  [...topicButtonsEl.children].forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.key === activeTopicKey);
  });
}

function stripHtml(input = "") {
  return input.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
}

async function translateToKorean(text) {
  if (!text) return "";
  if (translationCache.has(text)) return translationCache.get(text);

  const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=ko&dt=t&q=${encodeURIComponent(
    text
  )}`;

  try {
    const res = await fetch(url);
    const json = await res.json();
    const translated = (json?.[0] || []).map((chunk) => chunk[0]).join("");
    translationCache.set(text, translated || text);
    return translated || text;
  } catch {
    return text;
  }
}

async function fetchBingNewsRss(query, market) {
  const rssUrl = `https://www.bing.com/news/search?q=${encodeURIComponent(
    query
  )}&format=rss&mkt=${market}`;
  const proxy = `https://api.allorigins.win/raw?url=${encodeURIComponent(rssUrl)}`;

  const res = await fetch(proxy);
  const xmlText = await res.text();
  const xml = new DOMParser().parseFromString(xmlText, "text/xml");
  const items = [...xml.querySelectorAll("item")];

  return items.map((item) => ({
    title: item.querySelector("title")?.textContent || "",
    link: item.querySelector("link")?.textContent || "",
    pubDate: item.querySelector("pubDate")?.textContent || "",
    description: item.querySelector("description")?.textContent || "",
    source: item.querySelector("source")?.textContent || "Unknown",
  }));
}

async function loadTopic(topic) {
  currentTopicTitleEl.textContent = `${topic.label} 브리핑`;
  statusEl.textContent = "기사 수집/번역 중...";
  articleContainerEl.innerHTML = "";

  const collected = [];

  for (const lang of languageMarkets) {
    try {
      const feed = await fetchBingNewsRss(`${topic.query} ${lang.qSuffix}`, lang.market);
      feed.slice(0, 4).forEach((item) => collected.push({ ...item, lang: lang.tag }));
    } catch {
      // ignore one market failure to keep page usable
    }
  }

  if (!collected.length) {
    statusEl.textContent = "기사를 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.";
    articleContainerEl.innerHTML = "<p>데이터가 없습니다.</p>";
    return;
  }

  const translatedCards = await Promise.all(
    collected.map(async (item) => {
      const rawSummary = stripHtml(item.description).slice(0, 260);
      const [koTitle, koSummary] = await Promise.all([
        translateToKorean(item.title),
        translateToKorean(rawSummary),
      ]);
      return { ...item, koTitle, koSummary };
    })
  );

  translatedCards
    .sort((a, b) => new Date(b.pubDate).getTime() - new Date(a.pubDate).getTime())
    .forEach((article) => {
      const card = cardTemplate.content.cloneNode(true);
      card.querySelector(".lang").textContent = article.lang;
      card.querySelector(".origin-link").href = article.link;
      card.querySelector(".title").textContent = article.koTitle;
      card.querySelector(".summary").textContent = article.koSummary;
      card.querySelector(
        ".meta"
      ).textContent = `출처: ${article.source} · 발행: ${new Date(article.pubDate).toLocaleString("ko-KR")}`;
      articleContainerEl.appendChild(card);
    });

  statusEl.textContent = `총 ${translatedCards.length}건 표시 · 원문 자동 번역(한글)`;
}

refreshBtn.onclick = () => {
  const topic = topics.find((t) => t.key === activeTopicKey);
  if (topic) loadTopic(topic);
};

buildButtons();
loadTopic(topics[0]);

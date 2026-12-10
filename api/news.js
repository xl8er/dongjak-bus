// 뉴스 제목을 가져와 JSON으로 돌려주는 Vercel 서버 함수입니다. (주소: /api/news)
// 브라우저가 뉴스 사이트에서 직접 읽을 수 없어서(CORS), 이 함수가 대신 받아 옵니다.
// 아래 FEEDS를 위에서부터 차례로 시도하고, 처음 성공한 곳의 제목만 씁니다.
// 뉴스 본문은 가져오지 않고 제목과 매체 이름만 사용합니다.

var FEEDS = [
  { label: '구글 뉴스 주요기사', url: 'https://news.google.com/rss?hl=ko&gl=KR&ceid=KR:ko' },
  { label: '연합뉴스', url: 'https://www.yna.co.kr/rss/news.xml' },
  { label: '연합뉴스TV', url: 'https://www.yonhapnewstv.co.kr/browse/feed/' }
];

function decode(s) {
  return s
    .replace(/&#x([0-9a-f]+);/gi, function (_, h) { return String.fromCodePoint(parseInt(h, 16)); })
    .replace(/&#(\d+);/g, function (_, n) { return String.fromCodePoint(parseInt(n, 10)); })
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"').replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&');
}

function clean(s) {
  s = String(s || '').replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1');
  s = decode(s).replace(/<[^>]+>/g, ' ');
  return s.replace(/\s+/g, ' ').trim();
}

function tag(block, name) {
  var m = new RegExp('<' + name + '(?:\\s[^>]*)?>([\\s\\S]*?)</' + name + '>', 'i').exec(block);
  return m ? m[1] : '';
}

function parse(xml) {
  var items = [];
  var seen = {};
  var re = /<item[\s>][\s\S]*?<\/item>/gi;
  var m;
  while ((m = re.exec(xml)) !== null && items.length < 20) {
    var block = m[0];
    var title = clean(tag(block, 'title'));
    var source = clean(tag(block, 'source'));
    // 구글 뉴스는 "제목 - 매체" 모양이라 뒤의 매체 이름을 떼어 냅니다.
    var cut = title.lastIndexOf(' - ');
    if (cut > 0) {
      var tail = title.slice(cut + 3).trim();
      if (!source) source = tail;
      if (tail === source) title = title.slice(0, cut).trim();
    }
    if (title.length < 8 || seen[title]) continue;
    seen[title] = true;
    items.push({ title: title, source: source });
  }
  return items;
}

async function fetchFeed(feed) {
  var ctrl = new AbortController();
  var timer = setTimeout(function () { ctrl.abort(); }, 6000);
  try {
    var r = await fetch(feed.url, {
      signal: ctrl.signal,
      headers: { 'User-Agent': 'Mozilla/5.0 (compatible; busboard/1.0)', 'Accept': 'application/rss+xml, application/xml, text/xml, */*' }
    });
    if (!r.ok) return [];
    return parse(await r.text());
  } catch (e) {
    return [];
  } finally {
    clearTimeout(timer);
  }
}

module.exports = async function handler(req, res) {
  for (var i = 0; i < FEEDS.length; i++) {
    var items = await fetchFeed(FEEDS[i]);
    if (items.length >= 3) {
      res.setHeader('Cache-Control', 's-maxage=300, stale-while-revalidate=900');
      res.status(200).json({ ok: true, feed: FEEDS[i].label, fetchedAt: new Date().toISOString(), items: items });
      return;
    }
  }
  res.setHeader('Cache-Control', 'no-store');
  res.status(502).json({ ok: false, items: [] });
};

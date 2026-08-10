export interface NavLink {
  id: string;
  name: string;
  url: string;
  image: string;
}

export interface NavCategory {
  id: string;
  name: string;
  links: NavLink[];
}

const favicon = (domain: string) =>
  `https://www.google.com/s2/favicons?domain=${domain}&sz=128`;

export const navCategories: NavCategory[] = [
  {
    id: 'video',
    name: '视频',
    links: [
      { id: 'v1', name: 'Pornhub', url: 'https://www.pornhub.com', image: favicon('pornhub.com') },
      { id: 'v2', name: 'Xvideos', url: 'https://www.xvideos.com', image: favicon('xvideos.com') },
      { id: 'v3', name: 'XNXX', url: 'https://www.xnxx.com', image: favicon('xnxx.com') },
      { id: 'v4', name: 'RedTube', url: 'https://www.redtube.com', image: favicon('redtube.com') },
      { id: 'v5', name: 'xHamster', url: 'https://xhamster.com', image: favicon('xhamster.com') },
      { id: 'v6', name: 'SpankBang', url: 'https://spankbang.com', image: favicon('spankbang.com') },
      { id: 'v7', name: 'Tube8', url: 'https://www.tube8.com', image: favicon('tube8.com') },
      { id: 'v8', name: 'Eporner', url: 'https://www.eporner.com', image: favicon('eporner.com') },
      { id: 'v9', name: 'YouPorn', url: 'https://www.youporn.com', image: favicon('youporn.com') },
      { id: 'v10', name: 'Beeg', url: 'https://beeg.com', image: favicon('beeg.com') },
    ],
  },
  {
    id: 'community',
    name: '社区',
    links: [
      { id: 'c1', name: 'Reddit', url: 'https://www.reddit.com', image: favicon('reddit.com') },
      { id: 'c2', name: 'F95Zone', url: 'https://f95zone.to', image: favicon('f95zone.to') },
      { id: 'c3', name: '4chan', url: 'https://www.4chan.org', image: favicon('4chan.org') },
      { id: 'c4', name: 'Motherless', url: 'https://motherless.com', image: favicon('motherless.com') },
      { id: 'c5', name: 'PornHub社区', url: 'https://www.pornhub.com', image: favicon('pornhub.com') },
      { id: 'c6', name: 'xHam社区', url: 'https://xhamster.com', image: favicon('xhamster.com') },
      { id: 'c7', name: 'XNXX社区', url: 'https://www.xnxx.com', image: favicon('xnxx.com') },
      { id: 'c8', name: 'Lit论坛', url: 'https://forum.literotica.com', image: favicon('literotica.com') },
      { id: 'c9', name: 'Phun', url: 'https://phun.org', image: favicon('phun.org') },
      { id: 'c10', name: 'ViperGirls', url: 'https://vipergirls.to', image: favicon('vipergirls.to') },
    ],
  },
  {
    id: 'dating',
    name: '交友',
    links: [
      { id: 'd1', name: 'AFF', url: 'https://adultfriendfinder.com', image: favicon('adultfriendfinder.com') },
      { id: 'd2', name: 'Ashley', url: 'https://www.ashleymadison.com', image: favicon('ashleymadison.com') },
      { id: 'd3', name: 'Tinder', url: 'https://tinder.com', image: favicon('tinder.com') },
      { id: 'd4', name: 'Bumble', url: 'https://bumble.com', image: favicon('bumble.com') },
      { id: 'd5', name: 'OkCupid', url: 'https://www.okcupid.com', image: favicon('okcupid.com') },
      { id: 'd6', name: 'Badoo', url: 'https://badoo.com', image: favicon('badoo.com') },
      { id: 'd7', name: 'Match', url: 'https://www.match.com', image: favicon('match.com') },
      { id: 'd8', name: 'Zoosk', url: 'https://www.zoosk.com', image: favicon('zoosk.com') },
      { id: 'd9', name: 'Hinge', url: 'https://hinge.co', image: favicon('hinge.co') },
      { id: 'd10', name: 'POF', url: 'https://www.pof.com', image: favicon('pof.com') },
    ],
  },
  {
    id: 'store',
    name: '用品',
    links: [
      { id: 'st1', name: 'Lovehoney', url: 'https://www.lovehoney.com', image: favicon('lovehoney.com') },
      { id: 'st2', name: 'AdamEve', url: 'https://www.adameve.com', image: favicon('adameve.com') },
      { id: 'st3', name: 'PinkCherry', url: 'https://www.pinkcherry.com', image: favicon('pinkcherry.com') },
      { id: 'st4', name: 'SheVibe', url: 'https://shevibe.com', image: favicon('shevibe.com') },
      { id: 'st5', name: "Spencer's", url: 'https://www.spencersonline.com', image: favicon('spencersonline.com') },
      { id: 'st6', name: 'LELO', url: 'https://www.lelo.com', image: favicon('lelo.com') },
      { id: 'st7', name: 'We-Vibe', url: 'https://www.we-vibe.com', image: favicon('we-vibe.com') },
      { id: 'st8', name: 'Dame', url: 'https://www.dameproducts.com', image: favicon('dameproducts.com') },
      { id: 'st9', name: 'Babeland', url: 'https://www.babeland.com', image: favicon('babeland.com') },
      { id: 'st10', name: 'AnnSummers', url: 'https://www.annsummers.com', image: favicon('annsummers.com') },
    ],
  },
  {
    id: 'live',
    name: '直播',
    links: [
      { id: 'l1', name: 'Chaturbate', url: 'https://chaturbate.com', image: favicon('chaturbate.com') },
      { id: 'l2', name: 'Stripchat', url: 'https://stripchat.com', image: favicon('stripchat.com') },
      { id: 'l3', name: 'LiveJasmin', url: 'https://www.livejasmin.com', image: favicon('livejasmin.com') },
      { id: 'l4', name: 'BongaCams', url: 'https://bongacams.com', image: favicon('bongacams.com') },
      { id: 'l5', name: 'Cam4', url: 'https://www.cam4.com', image: favicon('cam4.com') },
      { id: 'l6', name: 'MyFreeCams', url: 'https://www.myfreecams.com', image: favicon('myfreecams.com') },
      { id: 'l7', name: 'Camsoda', url: 'https://www.camsoda.com', image: favicon('camsoda.com') },
      { id: 'l8', name: 'Streamate', url: 'https://www.streamate.com', image: favicon('streamate.com') },
      { id: 'l9', name: 'Flirt4Free', url: 'https://www.flirt4free.com', image: favicon('flirt4free.com') },
      { id: 'l10', name: 'ImLive', url: 'https://imlive.com', image: favicon('imlive.com') },
    ],
  },
  {
    id: 'novel',
    name: '小说',
    links: [
      { id: 'n1', name: 'Literotica', url: 'https://www.literotica.com', image: favicon('literotica.com') },
      { id: 'n2', name: 'Nifty', url: 'https://nifty.org', image: favicon('nifty.org') },
      { id: 'n3', name: 'LushStories', url: 'https://www.lushstories.com', image: favicon('lushstories.com') },
      { id: 'n4', name: 'ISS', url: 'https://www.indiansexstories.net', image: favicon('indiansexstories.net') },
      { id: 'n5', name: 'SexStories', url: 'https://www.sexstories.com', image: favicon('sexstories.com') },
      { id: 'n6', name: 'BDSMLib', url: 'https://www.bdsmlibrary.com', image: favicon('bdsmlibrary.com') },
      { id: 'n7', name: 'StoriesOn', url: 'https://storiesonline.net', image: favicon('storiesonline.net') },
      { id: 'n8', name: 'ASSTR', url: 'https://www.asstr.org', image: favicon('asstr.org') },
      { id: 'n9', name: 'Kristen', url: 'https://kristenboard.com', image: favicon('kristenboard.com') },
      { id: 'n10', name: 'McStories', url: 'https://www.mcstories.com', image: favicon('mcstories.com') },
    ],
  },
  {
    id: 'comic',
    name: '漫画',
    links: [
      { id: 'co1', name: 'nhentai', url: 'https://nhentai.net', image: favicon('nhentai.net') },
      { id: 'co2', name: 'Rule34', url: 'https://rule34.xxx', image: favicon('rule34.xxx') },
      { id: 'co3', name: 'e621', url: 'https://e621.net', image: favicon('e621.net') },
      { id: 'co4', name: 'Danbooru', url: 'https://danbooru.donmai.us', image: favicon('donmai.us') },
      { id: 'co5', name: 'Gelbooru', url: 'https://gelbooru.com', image: favicon('gelbooru.com') },
      { id: 'co6', name: 'Sankaku', url: 'https://chan.sankakucomplex.com', image: favicon('sankakucomplex.com') },
      { id: 'co7', name: 'Fakku', url: 'https://www.fakku.net', image: favicon('fakku.net') },
      { id: 'co8', name: 'HH', url: 'https://hentaihaven.org', image: favicon('hentaihaven.org') },
      { id: 'co9', name: 'Xbooru', url: 'https://xbooru.com', image: favicon('xbooru.com') },
      { id: 'co10', name: 'Paheal', url: 'https://rule34.paheal.net', image: favicon('paheal.net') },
    ],
  },
];

export const popupConfig = {
  title: '欢迎来到 18+ 成人导航站',
  description: '本站仅限 18 岁以上用户访问。汇集各大热门成人娱乐网站分类导航，点击即可快速访问。收藏本站，永不迷路！',
  showOnFirstVisit: true,
};
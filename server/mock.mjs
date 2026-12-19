/**
 * Mock 模型：无 API Key 时也能完整演练全流程。
 * 输出由输入的 beat / bible 驱动，保证"改大纲 → 正文跟着变"的可见因果。
 */
import { hash, paragraphs, sentences, countWords, truncate } from './util.mjs';
import { guessNames } from './importer.mjs';

function rng(seed) {
  let a = hash(String(seed)) || 1;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const pick = (r, arr) => arr[Math.floor(r() * arr.length) % arr.length];

const W = {
  sound: ['风从檐下穿过，带着湿土味。', '远处有铁器轻碰的声响，一下，又一下。', '能听见自己的呼吸，比想象中重。', '屋里有很轻的滴水声，落进某种容器里。', '街那头有人在收摊，竹竿磕在石板上。'],
  light: ['灯芯结了一段花，光压低了些。', '天光从纸窗渗进来，是灰白色。', '烛火被风推得歪了一下，影子跟着挪。', '月光落在门槛上，像一层薄霜。', '没有灯，只有炉膛里一点红。'],
  smell: ['空气里有旧木头和陈墨的味道。', '一股药味，苦得发涩。', '她闻到了雨前的那种腥气。', '桌上有冷掉的茶，浮着一层油光。'],
  body: ['他的手指停在袖口，没有再动。', '她把杯子放下，杯底磕出一声轻响。', '他往后退了半步，脚后跟碰到门槛。', '她没有立刻回答，先看了一眼门外。', '他抬起眼，目光在她脸上停了一瞬。'],
  think: ['他心里清楚，这一步退不得。', '她忽然意识到，对方等的不是这句话。', '有些事一旦问出口，就再也回不去了。', '这个念头只闪了一下，被她按了下去。'],
};

function sceneOpening(r, place, pov, timeWord) {
  const t = timeWord || '夜里';
  return [
    `${t}，${place}。${pick(r, W.sound)}`,
    `${pick(r, W.light)}${pick(r, W.smell)}`,
  ].join('');
}

function renderBeat(r, beat, cast) {
  const pov = beat.pov || cast[0] || '他';
  const name = /^[他她]$/.test(pov) ? pov : pov;
  const place = beat.place || '屋内';
  const lines = [];

  lines.push(sceneOpening(r, place, name, beat.time));
  lines.push(`${name}来的时候，${pick(r, W.think)}`);

  if (beat.goal) {
    lines.push(`这一趟，${name}是为了${beat.goal.replace(/^要/, '')}。`);
  }

  const obstacle = beat.obstacle || '';
  if (obstacle) {
    lines.push(`${obstacle.replace(/^[^，]*要/, '')}——对方把话摆在那里，不轻不重。`);
    lines.push(pick(r, W.body));
    lines.push(`“${pick(r, ['你知道我要什么。', '这件事，没有商量的余地。', '你确定要问下去？', '规矩就是规矩。'])}”`);
    lines.push(`${name}没有接话。${pick(r, W.think)}`);
  }

  if (beat.turn) {
    lines.push('转折来得很轻。');
    lines.push(`${beat.turn.replace(/^[^，]*发现/, '她发现')}。`);
    lines.push(pick(r, W.body));
  }

  if (beat.exit_hook) {
    lines.push(`${beat.exit_hook}。`);
    lines.push(`${name}的手指，慢慢收紧了。`);
  }

  return lines.join('\n\n');
}

/**
 * Mock 起名词库：按题材给出「处境 + 三个结果 + 三个代价」，与 naming_instant 的三种句式组合，
 * 每个题材可出 9 张长名卡 + 6 张古典短名卡；同一数据目录里反复「换一批」也不会很快重样。
 * 长名长度由句式保证在 10–16 字（|处境| + |结果| 落在 6–11），处境必须是能接「被」的动词。
 */
const MOCK_NAMING = {
  xuanhuan: {
    label: '玄幻', motifs: ['夺舍', '宗门', '魔尊'], tone: '短剧/反差',
    units: [
      {
        e: '夺舍',
        r: ['成了魔尊的师父', '反客为主', '被全宗通缉'],
        cost: ['每次动用魔功，我都要忘掉一个亲人的名字。', '原主的记忆每晚少一段，徒弟却越叫越亲。', '通缉令上的画像，长着我这张脸。'],
        tail: ['落魄的是身体，没落魄的是命。', '认贼作父的，到底是哪一个我。', '被通缉的那个，往往是唯一清醒的。'],
      },
      {
        e: '逐出宗门',
        r: ['继承了一座魔窟', '被魔头收徒', '成了散修头子'],
        cost: ['魔窟里的前辈个个是熟人，全都欠过我的债。', '魔头教功法的条件是，我不许再叫任何人师兄。', '散修只认银子不认命，保护费收到我心虚。'],
        tail: ['被赶出来的人，才看得清山门里的账。', '师父教的是剑，魔头教的是人心。', '没有宗门的人，只能自己立规矩。'],
      },
      {
        e: '抽中当圣子',
        r: ['成了全宗靶子', '住进了藏经阁', '被师姐们围观'],
        cost: ['每场比试都有人想废了我，赌注是下一任圣子。', '阁里的书只在半夜肯翻页，翻一页少一夜觉。', '围观的人里，有一位想取我性命的师姐。'],
        tail: ['被捧得越高，摔得越响。', '书里没有答案，书外全是刀。', '被看着长大的人，最不敢犯错。'],
      },
    ],
    short: [
      ['碑上刻错一笔', '祖碑上我的名字被刻错了一笔，从那天起，族里的功法都不认我。'],
      ['镜里多出一个我', '铜镜里多出一个我，他先我一步学会了本该我学的剑。'],
      ['纸傀儡开口求饶', '我折的纸傀儡半夜开口求饶，说它替我挡了三回雷劫。'],
      ['骨秤沉河之前', '镇上那杆骨秤称的不是货，是人命；秤砣沉河之前，我得把它赎回来。'],
      ['剑冢不长草', '剑冢里寸草不生，唯独我坟头那截断剑，年年开花。'],
      ['丹炉吃人', '宗门的丹炉每三年吃一个人，今年抽中的是杂役的我。'],
    ],
  },
  xianxia: {
    label: '仙侠', motifs: ['凡间', '师父', '香火'], tone: '短剧/轻喜',
    units: [
      {
        e: '贬下凡间',
        r: ['开起了小饭馆', '被徒弟追债', '成了土地公'],
        cost: ['仙籍被注销，连土地公都要对我收租。', '师门嫌我丢人，把我的名字从功德碑上凿了。', '方圆十里的香火归我管，我却再也听不见师父的声音。'],
        tail: ['仙路断了，饭还得照做。', '师父欠的债，徒弟来讨也算数。', '管一方土地的人，最想回的是天上。'],
      },
      {
        e: '罚去喂鹤',
        r: ['长生不老了', '被雷部通缉', '听懂了飞剑的话'],
        cost: ['长生不老的前提，是每逢月圆就变小一岁。', '雷部的追杀令贴满了三界，画师还画得很丑。', '飞剑一开口就骂人，骂的全是我师父。'],
        tail: ['长生是福，也可能是刑。', '偷来的东西，迟早要还。', '剑有心，人未必。'],
      },
      {
        e: '冤枉',
        r: ['被罚下山历练', '成了魔道座上宾', '捡到一柄断剑'],
        cost: ['下山那天，师父把我的佩剑收走了。', '魔道待我如上宾，正道从此见我就打。', '断剑只肯出鞘三次，每次都要我一样东西。'],
        tail: ['背了锅的人，走得最远。', '正邪两边都不待见，反倒自在。', '剑断了，路没断。'],
      },
    ],
    short: [
      ['飞升先排队', '天庭开始叫号飞升，我排在第九万位，前面还插满了关系户。'],
      ['师父欠我三百年', '师父闭关三百年，出关后比我年轻，还管我叫师叔。'],
      ['渡劫先押金', '渡劫要先交押金，我交完押金，天雷却临时改了日子。'],
      ['仙人也要交租', '仙人下凡也要交房租，房东是我，欠租的那位是雷部正神。'],
      ['灵山停水了', '灵山的泉眼枯了，佛祖让大家排队来我家院子里打水。'],
      ['香火打欠条', '山下的庙替我打了一张香火欠条，一欠就是三十年。'],
    ],
  },
  urban: {
    label: '都市', motifs: ['夜班', '旧物', '阴间'], tone: '短剧/都市奇谈',
    units: [
      {
        e: '裁员',
        r: ['接手了阎王殿', '开了家深夜当铺', '能听见旧物说话'],
        cost: ['阳寿成了唯一流通的货币，工资按阴间结算。', '当出去的东西会自己回来，带着上一任主人的麻烦。', '每一件旧物都要我替它了结一桩心愿，否则半夜吵个不停。'],
        tail: ['失业的人，接了份没人敢干的活。', '白天打烊，夜里开门，客人都不喘气。', '城市的旧物，记得每个人的亏欠。'],
      },
      {
        e: '拆迁',
        r: ['分到一间纸扎铺', '能看见房产证上的鬼', '接手了物业群'],
        cost: ['纸扎铺扎什么，第二天街上就多什么。', '鬼只在房产证上出现，每一张都写着我的名字。', '物业群里的业主，一半已经不在人世。'],
        tail: ['老城区拆掉的是墙，拆不掉的是账。', '房子有主，主人未必是人。', '邻里之间，活人和气些。'],
      },
      {
        e: '放鸽子',
        r: ['被红娘公司起诉', '嫁给了阎王义女', '收到冥婚请柬'],
        cost: ['红娘公司说我毁了他们百年招牌，要我在阴间赔。', '阎王义女看上了我，聘礼是一整条街的寿命。', '请柬的日期是下周，新郎那一栏已经签了我的名。'],
        tail: ['相亲相的是人，也可能是命。', '姻缘天定，天也有不讲理的时候。', '请柬到了，不去也得去。'],
      },
    ],
    short: [
      ['差评来自阎王', '我跑腿送错一单，收到的差评来自阎王，从此订单都来自阴间。'],
      ['楼道里多一层', '我家楼里的电梯半夜会多出一层，那一层的邻居全都认得我。'],
      ['末班车不报站', '末班公交不报站，坐过站的人第二天都会忘记自己是谁。'],
      ['深夜代驾单', '我接的深夜代驾单，乘客上车时都没有影子。'],
      ['便利店的夜班', '便利店夜班的客人只买一样东西：一段还没发生的明天。'],
      ['二手人生回收', '二手店高价回收人生，我卖掉了三年，换回一间铺面。'],
    ],
  },
  mystery: {
    label: '悬疑', motifs: ['死者', '旧案', '来信'], tone: '短剧/压迫',
    units: [
      {
        e: '冤枉入狱',
        r: ['收到死者来信', '成了头号嫌疑人', '开始替死人办事'],
        cost: ['写信的人，全是我素未谋面的死者。', '死者记得我的不在场证明，而我什么都不记得。', '每办完一件事，案卷里就会多出一页我的笔迹。'],
        tail: ['出狱不是结束，是倒计时的开始。', '查得越深，越像在查自己。', '死人比活人更怕真相被翻出来。'],
      },
      {
        e: '骗进凶宅',
        r: ['发现隔壁没人', '收到前住户的信', '开始梦到凶案'],
        cost: ['隔壁夜夜有脚步声，可那间房十年前就封了。', '信里的日期是十年前，写的却是我的近况。', '梦里凶手的脸，每天早上离我更近一点。'],
        tail: ['房租便宜的屋子，都有原因。', '前住户没走，只是换了种方式住着。', '梦里见过的事，总会在现实里对上号。'],
      },
      {
        e: '调进档案室',
        r: ['翻出一桩旧案', '被死者认出', '替死人说话'],
        cost: ['旧案的卷宗上，签名的警察全都失踪了。', '死者说他等我等了二十年，就为告诉我凶手是谁。', '每说一句话，档案室里就多一份我的档案。'],
        tail: ['档案会说话，只对不怕的人开口。', '死人开口，比活人可信。', '档案室里，每个人都是案卷。'],
      },
    ],
    short: [
      ['第七个证人', '案卷里只有六个证人，可笔录显示，第七个人也签了字。'],
      ['死者来签收', '我寄出的每一份快递，签收人都是三年前死去的人。'],
      ['备忘录多一页', '我的备忘录每天多一页，写的都是明天才会发生的事。'],
      ['楼上的脚步停了', '楼上空置十年，脚步声夜夜都有，直到昨晚停了。'],
      ['结案卷宗缺页', '我重启的旧案卷宗缺了一页，缺的那页写着我的名字。'],
      ['凶手写了序', '一本推理小说出版前作者死了，序言是凶手写的。'],
    ],
  },
  scifi: {
    label: '科幻', motifs: ['飞船', '记忆', '休眠舱'], tone: '短剧/冷峻',
    units: [
      {
        e: '提前唤醒',
        r: ['多了一份记忆', '接管了整艘船', '早醒了一千年'],
        cost: ['船上其余人还在沉睡，而氧气只够一个人用。', '多出来的记忆里，我亲手关掉了全船人的休眠舱。', '目的地还在四十年后，电池却只剩一格。'],
        tail: ['醒来最早的人，要替所有人做决定。', '记忆是船票，也是罪证。', '船还在飞，人已经不重要了。'],
      },
      {
        e: '检出异常',
        r: ['听懂了机器', '被当成病毒', '记得三十年后'],
        cost: ['机器们叫我“同型号”，却不肯告诉我出厂日期。', '清除病毒的程序已经启动，倒计时七天。', '我记得的三十年后，没有一个人还活着。'],
        tail: ['机器不会骗人，人会。', '被当成病毒的人，最清楚系统的漏洞。', '未来记得再清楚，也改不了过去。'],
      },
      {
        e: '备份了三次',
        r: ['多出九个我', '被自己顶替', '共用一份记忆'],
        cost: ['九个我分一份工资，还要轮流去上班。', '顶替我的那个，比我更像我自己。', '我们共用一份记忆，谁睡着谁就消失。'],
        tail: ['人多不一定力量大。', '最了解你的人，是另一个你。', '记忆只有一份，命却有很多条。'],
      },
    ],
    short: [
      ['休眠舱多一个', '飞船升空时有两百个休眠舱，醒来时数出了两百零一个。'],
      ['回信来自明天', '我发出的求救信号收到了回信，落款时间是明天。'],
      ['备份先醒了', '我的意识备份比我先醒来，并且拒绝让我登船。'],
      ['飞船改了航线', '导航日志里那条改航线的指令，用的是我的账号。'],
      ['电池只剩一格', '休眠舱的电池只剩一格，而目的地还有四十年。'],
      ['机器人请了假', '船上的机器人递了辞职信，理由是它做了一个梦。'],
    ],
  },
  romance: {
    label: '言情', motifs: ['婚约', '旧宅', '旧账'], tone: '短剧/甜虐',
    units: [
      {
        e: '退婚',
        r: ['嫁给了死对头', '继承了一座城', '成了他的债主'],
        cost: ['婚书上的名字不是我，聘礼却抬进了我家大门。', '继承条件只有一条：三年内不许再见到他。', '他欠我的那笔债，说好了要用一辈子来还。'],
        tail: ['退婚不是结束，是换了一种纠缠。', '先算账，后动心。', '喜欢一个人，和恨一个人，原来是同一件事。'],
      },
      {
        e: '闪婚',
        r: ['嫁给了顶头上司', '嫁进了仇人家', '认错了新郎'],
        cost: ['领证第二天才知道，他是我顶头上司，还要我隐藏婚史。', '仇家的聘礼单上，第一项就是我娘留下的铺子。', '认错的那个人追了三条街，说婚礼必须继续。'],
        tail: ['先结婚，后恋爱，账另算。', '嫁进仇家，日子得自己过明白。', '认错人不要紧，认准了就行。'],
      },
      {
        e: '撞了头',
        r: ['忘了丈夫是谁', '只记得仇人', '被两个人照顾'],
        cost: ['丈夫每天来医院，我每次都问他是谁。', '我谁都不记得，只记得那个伤我最深的人。', '照顾我的两个人，都说是我丈夫。'],
        tail: ['忘了的是事，忘不掉的是心。', '记得最牢的，往往是伤。', '真心假意，身体记得。'],
      },
    ],
    short: [
      ['婚书上的错字', '我的婚书上写错了名字，错的那个人当晚就来提亲了。'],
      ['退婚书没送出', '我写好的退婚书没送出去，因为他先一步把聘礼抬进了门。'],
      ['白月光来收租', '我出租的老宅来了位不交租的房客，是把我抛弃的白月光。'],
      ['情书寄错十年', '一封情书迟到了十年，寄信人和收信人都已经另嫁另娶。'],
      ['对象是仇家', '家里给我安排的相亲对象，是和我打了十年官司的那家人。'],
      ['月老欠我一箭', '红线牵了三次都断，月老说他的箭用完了，让我自己想办法。'],
    ],
  },
  history: {
    label: '历史', motifs: ['宫门', '账本', '诏书'], tone: '短剧/庙堂',
    units: [
      {
        e: '错认',
        r: ['成了御厨', '被当成了皇子', '接管了赈灾账'],
        cost: ['我只会做一碗面，太后却顿顿点名要。', '皇子们的争斗没人肯认输，除了我这个假的。', '账本上的每一笔亏空，都指向我最信任的人。'],
        tail: ['认错了人，倒活得比谁都明白。', '假皇子做久了，真皇子回来那天怎么办。', '贪的是银子，烂的是人心。'],
      },
      {
        e: '冒名顶替',
        r: ['状元没了', '认了个丞相当爹', '被招为驸马'],
        cost: ['换了卷子的人，用我的文章中了状元。', '丞相非要认我当爹，我爹还在村口种地。', '公主说驸马可以娶，但不能碰她的兵符。'],
        tail: ['文章是自己的，功名未必是。', '认来的爹，比亲爹难伺候。', '娶了公主，就没了自由身。'],
      },
      {
        e: '贬去顺天府',
        r: ['救了个乞丐', '被当成活神仙', '招来锦衣卫'],
        cost: ['那个乞丐吃了我三碗粥，留下一块免死金牌。', '来求神的人太多，粥棚的米眼看就不够了。', '锦衣卫说我私通乱党，证据是那块免死金牌。'],
        tail: ['一碗粥，能救人，也能惹事。', '被当成神仙的人，自己知道几斤几两。', '做善事也得看年月。'],
      },
    ],
    short: [
      ['诏书送错了', '一封立储诏书送错了门，送到了我这个看城门的小兵手里。'],
      ['御膳房罢工', '御膳房集体罢工，皇上点了我这个洗碗的顶上。'],
      ['新科状元是替身', '新科状元是我替考来的，现在他要我进京做官。'],
      ['太后爱看话本', '太后迷上了我写的话本，非要我把结局改成她自己。'],
      ['边关来的是她', '镇守边关十年的将军回来了，摘下头盔竟是我逃婚的未婚妻。'],
      ['朕的账本丢了', '皇上丢了私账本，全城搜捕，账本就在我的枕头底下。'],
    ],
  },
  infinite: {
    label: '无限流', motifs: ['副本', '主神', '队友'], tone: '短剧/高压',
    units: [
      {
        e: '断网',
        r: ['听不见主神了', '看到了通关条件', '只和自己组队'],
        cost: ['没有提示的副本里，死亡不再能重来。', '通关条件写着：活到最后的必须不是我。', '每个队友都是另一条时间线的我，谁也不服谁。'],
        tail: ['没有规则的游戏，才最要命。', '看清规则的人，先被规则盯上。', '队友越多，我越孤独。'],
      },
      {
        e: '踢出队伍',
        r: ['只能单人通关', '被分到新手村', '捡了个拖油瓶'],
        cost: ['单人通关的奖励翻倍，死亡也是真的。', '新手村里全是退役的老怪物，个个想收徒。', '拖油瓶每关都哭，一哭就有隐藏关卡。'],
        tail: ['一个人也能活，只是慢一点。', '最安全的地方，往往最危险。', '带个累赘，反倒走得更远。'],
      },
      {
        e: '判定失败',
        r: ['留在了副本里', '被主神拉黑', '成了副本NPC'],
        cost: ['副本里的时间不流动，外面已经过了十年。', '拉黑之后没有奖励，也没有退出键。', '成了NPC才发现，他们全都记得自己曾经是人。'],
        tail: ['输不起的人，才留在游戏里。', '没有规则，才是最大的规则。', '当久了配角，就忘了自己是主角。'],
      },
    ],
    short: [
      ['副本发错人', '新手副本发到了我手上，难度标注是：团灭一百次。'],
      ['队友死了三次', '我的队友已经死了三次，每次都能在下一个副本准时归队。'],
      ['通关条件缺失', '这次的副本没有通关条件，出口却只有一扇。'],
      ['主神欠我奖励', '我通关了十个副本，主神的奖励结算页面一直显示维护中。'],
      ['退出键失灵了', '副本通关后退出键失灵了，系统提示：余额不足。'],
      ['第七轮没有黎明', '这个副本有六轮黑夜，第七轮之后，太阳没有再升起来。'],
    ],
  },
  cthulhu: {
    label: '克苏鲁', motifs: ['旧书', '门', '低语'], tone: '短剧/诡异',
    units: [
      {
        e: '旧书砸中',
        r: ['听见了低语', '成了守门人', '被旧神记住'],
        cost: ['书页每翻一页，我就忘掉一件重要的事。', '门后不是走廊，是某种正在醒来的东西。', '它不想要我的命，它要我记得它的名字。'],
        tail: ['知道得越多，越回不去。', '门开了，就关不上了。', '被人记住的神，才真正存在。'],
      },
      {
        e: '鬼压床',
        r: ['走到了海边', '画出了不存在的城', '被同一个人叫醒'],
        cost: ['醒来时鞋里全是海水，可我住在内陆。', '画里的城，第二天出现在了新闻里。', '叫醒我的人每次都是同一张脸，可我不认识他。'],
        tail: ['梦走过的地方，身体也记得。', '画出来的东西，迟早会来。', '熟悉的脸，未必是活人。'],
      },
      {
        e: '派去守塔',
        r: ['发现夜里有船', '听懂了海雾的话', '数不清自己'],
        cost: ['回来的船三十年前就沉了，船上的人还在招手。', '海雾一开口，灯塔的灯就得灭一盏。', '镜子里的我，比外面多出一个。'],
        tail: ['灯塔照的不是海，是别的东西。', '雾里有人，也可能不是人。', '自己有几个，数清楚就输了。'],
      },
    ],
    short: [
      ['门后不是走廊', '我家的房门打开后不是走廊，是一片正在涨潮的海。'],
      ['神明来讨债', '来敲门的神明说我欠祂一次供奉，利息是我全部的记忆。'],
      ['镜子先眨了眼', '镜中的我比我先眨了眼，从那天起它不再模仿我。'],
      ['旧神睡过头', '负责托梦的旧神睡过了头，我的梦已经空了三个月。'],
      ['祭品退货了', '献祭台把我退了回来，理由是：灵魂成色不足。'],
      ['低语者排着队', '半夜窗外的低语者排起了队，都想第一个告诉我真相。'],
    ],
  },
  farming: {
    label: '种田', motifs: ['田地', '灶台', '粮仓'], tone: '短剧/烟火气',
    units: [
      {
        e: '分家',
        r: ['分到十亩荒地', '靠一口灶发家', '引来全村借粮'],
        cost: ['地里的粮食只够吃到开春，亲戚却都来借种。', '灶王爷显灵的条件是，我每天亲手做三顿饭。', '借出去的粮食，收成时要用双倍的人情来还。'],
        tail: ['地不欺人，人欺人。', '吃饱了，才有力气讲道理。', '荒年里的好人，最难当。'],
      },
      {
        e: '赶出家门',
        r: ['捡到一口灵泉', '嫁了个常胜将军', '把荒地种成田'],
        cost: ['灵泉一天只出一桶，喝的人越多越浑。', '将军入赘的条件，是我教他种地。', '田只认我家的种子，换了人就颗粒无收。'],
        tail: ['被赶出来的人，最懂一粒米的贵重。', '日子是人过出来的，不是说出来的。', '地认人，比人认人实在。'],
      },
      {
        e: '休弃',
        r: ['卖光了全家的菜', '换回一张菜谱', '捡回一个书生'],
        cost: ['菜卖光了，婆家一口都没落下，全进了我的私房。', '菜谱上的菜，吃一口就想起一件旧事。', '书生说他会记账，账本上却只有我的名字。'],
        tail: ['被休的人，也能把日子过旺。', '一张菜谱，半本家史。', '捡回来的人，得管饭。'],
      },
    ],
    short: [
      ['荒地自己长粮', '分家分到十亩荒地，一夜之间自己长出了粮食。'],
      ['灶王爷来蹭饭', '我做的饭太香，灶王爷天天来蹭，还帮忙看火。'],
      ['灵泉打了折', '后山的灵泉打折促销，喝一口只灵半天。'],
      ['粮仓装不下', '我家粮仓装不下新粮，县太爷带人连夜上门借粮。'],
      ['鸡蛋里有钱', '我家的母鸡下的蛋里包着铜钱，全家开始数鸡。'],
      ['冬天不冷了', '搬进新宅后冬天不冷了，柴火却一夜之间翻了十倍。'],
    ],
  },
  palace: {
    label: '宫斗', motifs: ['后宫', '太后', '旧账'], tone: '短剧/权谋',
    units: [
      {
        e: '落选',
        r: ['留在宫里扫地', '被太后看中', '成了皇后心腹'],
        cost: ['扫的不是地，是各宫递出来的密信。', '太后要我用这双手，替她算一笔三十年的旧账。', '皇后信我，是因为她手里握着我全家的性命。'],
        tail: ['宫里没有白给的恩宠。', '站在谁身边，比站在哪里更要紧。', '最亲的心腹，往往知道得太多。'],
      },
      {
        e: '打入冷宫',
        r: ['收下一批宫女', '开了间小厨房', '当上了军师'],
        cost: ['投奔的人越多，送进来的密信就越多。', '小厨房的规矩是：吃饭前先交一桩秘密。', '嫔妃们听我的主意，代价是替我挡一次祸。'],
        tail: ['冷宫不冷，人心才冷。', '一口热饭，能换一句真话。', '出主意的人，最先被出卖。'],
      },
      {
        e: '抄家',
        r: ['进宫当了绣娘', '成了皇后的人', '重掌了家里旧账'],
        cost: ['绣的每一件龙袍上，都藏着一个名字。', '皇后的人不好当，她要我去查太后。', '旧账翻开，第一页就是当年抄我家的那个人。'],
        tail: ['针线里能藏话，也能藏刀。', '跟对了人，也得留一手。', '账要一笔一笔算。'],
      },
    ],
    short: [
      ['太后想退休', '太后说她想退休，让我替她管三天后宫试试。'],
      ['皇后在记账', '皇后记的账里没有银子，只有每个人欠她的人情。'],
      ['冷宫通暖气', '冷宫一夜之间通了暖气，住进去的嫔妃都不肯出来了。'],
      ['贵妃去种地', '贵妃包了御花园的角落地，种出来的菜比御膳房的新鲜。'],
      ['朕不想翻牌', '皇上连续一个月不翻牌，敬事房把牌子送到了我这里。'],
      ['太医开错方', '太医给我开的方子里，有一味药是给皇后准备的毒。'],
    ],
  },
};

export function mockProse(ctx = {}) {
  const { project = {}, chapter = {}, text = '', seed = '' } = ctx;
  const beats = chapter.outline?.beats || [];
  const cast = (chapter.outline?.cast || project.castNames || ['他']).filter(Boolean);
  const r = rng(`${project.id || ''}-${chapter.n || 0}-${seed}`);
  const targetWords = Math.min(chapter.outline?.targetWords || project.lengthPlan?.wordsPerChapter || 2400, 2600);

  const parts = [];
  if (text && text.trim()) {
    // 续写：接住最后一句话的语感
    parts.push(`那句话落地之后，屋里静了片刻。`);
  }

  if (!beats.length) {
    const fallback = [
      { pov: cast[0] || '他', place: '屋内', goal: '弄清一件旧事', obstacle: '对方不肯说', turn: '她发现对方也在等', exit_hook: '门外传来脚步声' },
    ];
    for (const b of fallback) parts.push(renderBeat(r, b, cast));
  } else {
    beats.forEach((b, i) => {
      if (i > 0) parts.push(pick(r, ['半个时辰后。', '话说到这里，天已经暗透了。', '再开口时，两个人都换了语气。', '事情没有结束，只是换了个方向。']));
      parts.push(renderBeat(r, b, cast));
    });
  }

  // 补足篇幅：加一段余韵与钩子
  parts.push([
    `${pick(r, W.sound)}`,
    `${cast[0] || '他'}站起身，${pick(r, ['把椅子推回原位', '替她把门掩上', '在门口停了一停'])}。`,
    `${pick(r, ['有些账，迟早要算。', '这一夜之后，很多事都不一样了。', '他没有回头。'])}`,
  ].join(''));

  let out = parts.join('\n\n');
  // 用短段扩写到目标篇幅（mock 的"篇幅填充"，真实模型不需要）
  const fillers = [
    `窗外的雨小了些，石板路上积着水，映出半截灯影。`,
    `隔墙有人在低声说话，听不清内容，只听见尾音往下坠。`,
    `茶已经凉透，杯壁上留着一圈深色的痕。`,
    `她想起很多年前的一个下午，也是这样的光。`,
    `檐下的风铃响了一下，随即又静下去。`,
    `桌上的账册摊开着，最后一页的字迹比前面用力。`,
    `楼下的门开了又合，脚步声停在半途。`,
    `灯花爆了一下，屋里暗了半寸。`,
    `有人在外头磨刀，声音很慢。`,
    `桌上那碗面已经坨了，筷子还架着。`,
    `风把窗纸吹得鼓起来，又贴回去。`,
    `远处的更鼓敲过三下，尾音散在巷子里。`,
    `墙角的影子挪了挪，像是有人换了个姿势。`,
    `她把袖口收紧，指尖有点凉。`,
    `井台边有水渍，一直延到门口。`,
    `街上有马蹄声，近了一阵又远了。`,
    `灶膛里还剩一点火，映着半张脸。`,
    `屋檐滴水，落在石阶上，一下一下。`,
  ];
  let i = 0;
  const offset = Math.abs(Number(chapter.n || 0)) * 3;
  while (countWords(out) < targetWords * 0.86 && i < 60) {
    out += `\n\n${fillers[(i + offset) % fillers.length]}`;
    i++;
  }
  return out;
}

/* ---------------- JSON 任务 ---------------- */

const NAMES = ['林砚', '沈渡', '苏晚', '裴照', '阿箬', '陆停舟', '白蘅', '谢无咎'];

export function mockJSON(task, ctx = {}) {
  const { project = {}, chapter = {}, extra = {} } = ctx;
  const r = rng(`${task}-${project.id || ''}-${chapter.n || 0}-${extra.seed || ''}`);
  const genre = project.genre || 'xuanhuan';
  const cast = ctx.cast?.length ? ctx.cast : NAMES.slice(0, 3);
  const title = project.title || '无名之书';

  if (task === 'chat_brief') {
    // 对话开书：按关键词挑一套 canned 设定卡，保证 Mock 下一轮就 ready
    const history = (extra.messages || []).filter((m) => m && m.role === 'user');
    const text = String(history[history.length - 1]?.content || '');
    const PACKS = {
      urban: {
        title: '被裁员那天，我成了对门公司的救星',
        premise: '被裁当天替对门公司送文件，对方老板递来一份只有我能看懂的合同，签了就替全公司背锅。',
        styles: ['webnovel', 'cinematic'], hook: '合同最后一页，签的是我明天的入职日期。',
        dirs: [
          { name: '反向入职', angle: '把“被裁”变成谈判筹码，一层层拆开对门公司的账。', tone: '冷峻、快节奏' },
          { name: '全公司背锅', angle: '每签一份合同就多背一口锅，赢回职位的同时失去退路。', tone: '压抑、黑色幽默' },
        ],
      },
      mystery: {
        title: '死者来签收那天，我还在加班',
        premise: '加班到凌晨的快递员收到一份寄给自己的包裹，寄件人三天前已经死了，签收单上是我的字。',
        styles: ['cold', 'cinematic'], hook: '监控里，签收的人是我，可那一小时我在开会。',
        dirs: [
          { name: '时间差', angle: '沿着监控和签收单的时间矛盾，倒查三天里的每一小时。', tone: '冷静、细节流' },
          { name: '替身', angle: '有人用我的身份活了一小时，代价是我必须找出他。', tone: '悬疑、压迫' },
        ],
      },
      xianxia: {
        title: '师尊飞升后，我替他还了三十笔债',
        premise: '师尊飞升留下三十笔因果债，我是唯一记得他的人，每还一笔就忘掉一段与他有关的记忆。',
        styles: ['classical', 'cold'], hook: '还到最后一笔时，债主问我：你师尊叫什么？',
        dirs: [
          { name: '还债忘人', angle: '每一笔债都拿走一段记忆，最后连为何还债都不记得。', tone: '苍凉、克制' },
          { name: '债主名单', angle: '三十个债主各有算计，还债顺序就是权力地图。', tone: '权谋、冷峻' },
        ],
      },
      infinite: {
        title: '副本通关后，主神欠我三百积分',
        premise: '通关副本后主神赖账，我拿着规则漏洞反手冻结了它的积分池，全服玩家开始追杀我。',
        styles: ['webnovel', 'lightnovel'], hook: '系统提示：你已被列为“规则漏洞”，奖励全服通缉。',
        dirs: [
          { name: '漏洞倒逼', angle: '用规则原文反制主神，每赢一次就多一条漏洞。', tone: '爽感、快节奏' },
          { name: '全服公敌', angle: '积分是硬通货，所有人都想从我身上撕一块。', tone: '热血、群像' },
        ],
      },
      xuanhuan: {
        title: '天骄陨落后，我在宗门当烧火童',
        premise: '天骄陨落那夜，我在丹炉前烧火，炉火里浮出他的脸，他说只要我替他烧满七百炉就还我自由。',
        styles: ['cold'], hook: '第七炉烧完，炉底浮出我的名字。',
        dirs: [
          { name: '炉中残魂', angle: '每烧一炉就换来一段记忆，也换来一次反噬。', tone: '冷峻、悬疑' },
          { name: '宗门账簿', angle: '烧火童的身份是假的，真正要查的是宗门欠下的炉债。', tone: '权谋、慢热' },
        ],
      },
    };
    const pack = /都市|公司|裁员|职场|豪门|老板/.test(text) ? PACKS.urban
      : /悬疑|案|死者|凶|失踪|监控/.test(text) ? PACKS.mystery
      : /仙|剑|宗门|师尊|飞升/.test(text) ? PACKS.xianxia
      : /无限|副本|主神|积分/.test(text) ? PACKS.infinite
      : PACKS.xuanhuan;
    return {
      ok: true,
      reply: `我先按「${pack.title.slice(0, 6)}…」这条路整理了一版，看看右边的设定卡，想换口味就直说。`,
      ready: true,
      brief: {
        title: pack.title,
        premise: pack.premise,
        genre: pack === PACKS.urban ? 'urban' : pack === PACKS.mystery ? 'mystery' : pack === PACKS.xianxia ? 'xianxia' : pack === PACKS.infinite ? 'infinite' : 'xuanhuan',
        styles: pack.styles,
        pov: 'first',
        tense: '过去时',
        platform: '番茄',
        chapterCount: 12,
        wordsPerChapter: 1400,
        autoLoop: true,
        directions: pack.dirs.map((d, i) => ({ ...d, hook: i === 0 ? pack.hook : '' })),
      },
    };
  }

  if (task === 'assistant_plan') {
    // 书稿助手（Mock）：按关键词做确定性意图路由，保证无 Key 也能测通“当前书继续操作”。
    const users = (extra.messages || []).filter((m) => m && m.role === 'user');
    const text = String(users[users.length - 1]?.content || '').trim();
    const chM = text.match(/第\s*(\d+)\s*章/);
    const chapter = chM ? Number(chM[1]) : undefined;
    const rangeM = text.match(/第?\s*(\d+)\s*[–—\-~到至]\s*第?\s*(\d+)\s*章/);
    const cnNum = (s) => ({ 一: 1, 二: 2, 两: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9, 十: 10 }[s] || null);
    const cnRange = text.match(/([一二两三四五六七八九十])\s*章/);
    const plan = (reply, action, extraFields = {}) => ({ ok: true, reply, action: action || { type: 'none' }, ...extraFields });

    if (/(新开一本|新建一本|另开一本|重开一局|再写一本新书|换一本新书|换个题材重开)/.test(text)) {
      return plan('好，我们新开一本。', { type: 'new_book' });
    }
    // 自动继续 / 全量处理：按诊断挑下一个可处理的问题；没有就收尾
    if (/(自动继续|全部处理|都处理|处理完|所有问题|这些问题|剩余问题|闭环|自动把?.*(问题|冲突).*(处理|解决))/.test(text)) {
      const diag = extra.diagnosis || {};
      const issues = Array.isArray(diag.issues) ? diag.issues : [];
      const pick = (codes) => issues.find((x) => codes.includes(x.code) && x.suggest);
      const it = pick(['job_paused', 'job_failed'])
        || pick(['rulebook_invalid', 'rulebook_empty', 'no_rulebook'])
        || pick(['outline_rule_conflict', 'outline_logic_high'])
        || pick(['no_volumes'])
        || pick(['missing_outline'])
        || pick(['chapter_low_score', 'chapter_high_issues'])
        || pick(['no_bible']);
      if (!it) return plan('当前没有可以自动处理的问题了。', { type: 'none' }, { autoContinue: false });
      const suggested = it.suggest;
      if (suggested === 'resolve_conflict') return plan('检测到暂停任务，正在自动处理冲突并继续。', { type: 'resolve_conflict', jobId: it.jobId || '' }, { autoContinue: true });
      if (suggested === 'generate_rulebook') return plan('规则卡需要处理，正在重新生成。', { type: 'generate_rulebook' }, { autoContinue: true });
      if (suggested === 'generate_volumes') return plan('还没有分卷规划，先生成分卷。', { type: 'generate_volumes' }, { autoContinue: true });
      if (suggested === 'outline_repair') return plan(`第${it.chapter}章大纲有冲突，先按规则账本重建。`, { type: 'outline_repair', chapter: it.chapter || 1 }, { autoContinue: true });
      if (suggested === 'outline_one') return plan(`继续补第${it.chapter}章大纲。`, { type: 'outline_one', chapter: it.chapter || 1 }, { autoContinue: true });
      if (suggested === 'repair_chapter') return plan(`第${it.chapter}章还有问题，先定点修复。`, { type: 'repair_chapter', chapter: it.chapter || 1 }, { autoContinue: true });
      if (suggested === 'generate_bible') return plan('先重新生成全书圣经。', { type: 'generate_bible' }, { autoContinue: true });
      return plan('当前问题需要人工决定。', { type: 'none' }, { autoContinue: false });
    }
    if (/取消.*任务|停掉.*任务|停止.*任务/.test(text)) return plan('好，取消最近的任务。', { type: 'cancel_job' });
    if (/(处理冲突|自动处理|修好.*继续|修复.*(然后|并)?继续|把.*暂停.*(处理|修好|继续)|卡住.*(怎么|帮|处理)|处理.*(暂停|冲突))/.test(text)) {
      return plan('我先诊断原因，能自动修的就修好再继续。', { type: 'resolve_conflict' });
    }
    if (/(继续任务|继续吧|继续上次|恢复任务|接着跑|^继续$)/.test(text)) return plan('好，继续这个任务。', { type: 'resume_job' });
    if (/(诊断|有什么问题|哪里有问题|什么问题|检查.*(书|作品|状态)|卡在哪|进度|什么情况)/.test(text) && !/第\s*\d+\s*章/.test(text)) {
      return plan('我先看一下当前作品的状态。', { type: 'diagnose' });
    }
    // 规则卡
    if (/(整理.*规则|规则卡.*整理|标签|表现词)/.test(text)) return plan('好，整理规则卡标签。', { type: 'relabel_rulebook' });
    if (/((重新|重建|重做)?生成.*规则卡|规则卡.*(重新|重建|重做|生成))/.test(text)) return plan('好，重新生成规则卡。', { type: 'generate_rulebook' });
    if (/(规则卡|规则.*(检查|对不对|有没有问题)|检查.*规则)/.test(text)) return plan('我检查一下规则卡和各章账本。', { type: 'check_rules' });
    // 正在换方向/重生成圣经
    if (/(换.*方向|方向.*(换|重新|来一)|(生成|重新).*方向)/.test(text)) return plan('好，换一批方向。', { type: 'generate_directions' });
    if (/((重新|重写|重建|生成).*圣经|圣经.*(重新|重写|重建|生成))/.test(text)) return plan('好，重新生成全书圣经。', { type: 'generate_bible' });
    if (/((生成|规划|重排|重建).*分卷|分卷.*(生成|规划|重排|重建))/.test(text)) return plan('好，规划全书分卷。', { type: 'generate_volumes' });
    // 改设定圣经
    const biblePatch = {};
    const themeM = text.match(/主题(?:改成|改为|换成|更新为|设为)\s*[「"《]?([^」"》。\n]{2,80})/);
    if (themeM) biblePatch.theme = themeM[1].trim();
    const loglineM = text.match(/(?:卖点|一句话卖点)(?:改成|改为|换成|更新为)\s*[「"《]?([^」"》。\n]{2,120})/);
    if (loglineM) biblePatch.logline = loglineM[1].trim();
    const conflictM = text.match(/核心冲突(?:改成|改为|换成|更新为)\s*[「"《]?([^」"》。\n]{2,160})/);
    if (conflictM) biblePatch.conflict = conflictM[1].trim();
    const heroNameM = text.match(/主角(?:名字?)?(?:改成|改为|换成|改名?为)\s*([\u4e00-\u9fa5]{2,4})/);
    if (heroNameM) biblePatch.protagonist = { name: heroNameM[1] };
    if (Object.keys(biblePatch).length) return plan('好，我来更新设定圣经。', { type: 'update_bible', biblePatch });
    if (/(检查.*(设定|圣经)|(设定|圣经).*检查|设定.*(有没有问题))/.test(text)) return plan('我检查一下设定与规则。', { type: 'check_rules' });
    // 改基础设定/参数
    const patch = {};
    const titleM = text.match(/书名(?:改成|改为|换成|设为)\s*[《「"']?([^》」"'\n，,。]{2,20})/);
    if (titleM) patch.title = titleM[1].trim();
    const wordsM = text.match(/(?:每章字数|每章|字数)(?:改成|改为|调到|设为|设置为)?\s*(\d{3,4})/);
    if (wordsM) patch.lengthPlan = { ...(patch.lengthPlan || {}), wordsPerChapter: Number(wordsM[1]) };
    const chaptersM = text.match(/(?:计划章数|总章数|计划|章数)(?:改成|改为|调到|设为|设置为)?\s*(\d{1,3})\s*章?/);
    if (chaptersM && /章数/.test(text)) patch.lengthPlan = { ...(patch.lengthPlan || {}), targetChapters: Number(chaptersM[1]) };
    const genreKw = text.match(/玄幻|仙侠|都市|悬疑|科幻|言情|历史|无限流|克苏鲁|种田|宫斗/);
    if (/题材/.test(text) && genreKw) patch.genre = genreKw[0];
    if (/视角/.test(text)) {
      const povKw = [['第一人称', 'first'], ['第三人称限知', 'third-limited'], ['第三人称全知', 'third-omniscient'], ['双视角', 'dual']].find(([k]) => text.includes(k));
      if (povKw) patch.pov = povKw[0];
    }
    if (/文风/.test(text)) {
      const styles = [['冷峻白描', '冷峻白描'], ['古典雅致', '古典雅致'], ['网文爽感', '网文爽感'], ['电影感', '电影感'], ['轻小说', '轻小说'], ['意识流', '意识流']].filter(([k]) => text.includes(k)).map(([, v]) => v);
      if (styles.length) patch.styles = styles;
    }
    if (/平台/.test(text)) {
      const pl = ['番茄', '知乎盐选', '传统出版', '通用', '起点'].find((k) => text.includes(k));
      if (pl) patch.platform = pl;
    }
    const settings = {};
    if (/(关掉|关闭|取消)自动闭环|自动闭环.*关/.test(text)) settings.autoLoop = false;
    if (/(打开|开启|启用)自动闭环|自动闭环.*开/.test(text)) settings.autoLoop = true;
    if (/(关掉|关闭|取消)自动修复|自动修复.*关/.test(text)) settings.autoRepair = false;
    if (/(打开|开启|启用)自动修复|自动修复.*开/.test(text)) settings.autoRepair = true;
    if (/(关掉|关闭|取消)黄金三章|黄金三章.*关/.test(text)) settings.goldenThree = false;
    if (/(打开|开启|启用)黄金三章|黄金三章.*开/.test(text)) settings.goldenThree = true;
    if (/阈值(?:改成|改为|调到|设为|设置为)?\s*(\d(?:\.\d)?)/.test(text)) settings.autoRepairThreshold = Number(text.match(/阈值(?:改成|改为|调到|设为|设置为)?\s*(\d(?:\.\d)?)/)[1]);
    if (Object.keys(settings).length) patch.settings = settings;
    if (Object.keys(patch).length) return plan('好，我来调整作品设定。', { type: 'patch_project', patch });
    // 大纲（先于正文，避免“写下一章大纲”被当成写正文）
    if (/大纲/.test(text)) {
      if (/列(一下|出)?.{0,8}大纲|看看.*大纲|大纲.*(是什么|有哪些|列出来)/.test(text) && !/(生成|重新|重写|重建|补|写|修)/.test(text)) {
        return plan('大纲可以在「大纲」页查看；要我重新生成哪一章，直接说「重新生成第4章大纲」。', { type: 'none' });
      }
      if (/(冲突|重建|修复|修一下|不符|账本)/.test(text)) return plan('好，按规则账本重建这章大纲。', { type: 'outline_repair', chapter: chapter || 1 });
      if (/(批量|所有|全部|前\s*[一二两三四五六七八九十\d]+\s*章|第?\s*\d+\s*[–—\-~到至]\s*第?\s*\d+\s*章)/.test(text)) {
        let from = rangeM ? Number(rangeM[1]) : (chapter || 1);
        let to = rangeM ? Number(rangeM[2]) : (cnRange ? from + (cnNum(cnRange[1]) || 3) - 1 : from + 2);
        if (/前三章/.test(text)) { from = 1; to = 3; }
        return plan('好，批量生成大纲。', { type: 'outline_batch', from, to });
      }
      return plan('好，列这一章大纲。', { type: 'outline_one', ...(chapter ? { chapter } : {}) });
    }
    // 批量写
    if (/(批量写|连写|写第?\s*\d+\s*[–—\-~到至]\s*第?\s*\d+\s*章|写前\s*[一二两三四五六七八九十\d]+\s*章)/.test(text)) {
      let from = rangeM ? Number(rangeM[1]) : 1;
      let to = rangeM ? Number(rangeM[2]) : (cnRange ? from + (cnNum(cnRange[1]) || 1) - 1 : 3);
      if (/前三章/.test(text)) { from = 1; to = 3; }
      return plan('好，批量写这几章。', { type: 'batch_write', from, to });
    }
    if (/重写.*第?\s*(\d+)\s*章|第\s*(\d+)\s*章.*重写/.test(text)) {
      const n = Number((text.match(/第\s*(\d+)\s*章/) || [])[1]) || chapter || 1;
      return plan('好，重写这一章。', { type: 'write_chapter', chapter: n });
    }
    if (/(写下一章|下一章|再写一章|续写)/.test(text)) return plan('好，写下一章。', { type: 'next_chapter' });
    if (/(写|生成).*第?\s*\d+\s*章.*(正文)?|写第?\s*\d+\s*章/.test(text)) {
      return plan('好，写这一章。', { type: 'write_chapter', ...(chapter ? { chapter } : {}) });
    }
    if (/(修|修复|硬伤|分低|分数低|低分|审校.*(没过|问题))/.test(text)) {
      return plan('好，按审校问题修这一章。', { type: 'repair_chapter', ...(chapter ? { chapter } : {}) });
    }
    if (/(审校|重新审|复审)/.test(text)) return plan('好，重新审校。', { type: 'review_chapter', ...(chapter ? { chapter } : {}) });
    return plan('我可以处理当前作品：诊断问题、改设定、列大纲、写/修章节、处理暂停任务。想先做哪一件？', { type: 'none' });
  }

  if (task === 'directions') {
    const premise = String(extra.premise || project.premise || '一个尚未命名的世界').trim();
    const core = premise.replace(/\s+/g, '').replace(/[。！？…]+$/, '');
    let shortCore = core;
    if (core.length > 30) {
      const cut = core.slice(0, 30);
      const clean = cut.replace(/[^，。；！？]*$/, '').replace(/[，、；：]+$/, '');
      shortCore = (clean.length >= 12 ? clean : cut) + '……';
    }
    const lead = /[。！？…]$/.test(shortCore) ? shortCore : shortCore + '。';
    const angleIds = (extra.angles && extra.angles.length)
      ? extra.angles.slice(0, 6)
      : ['concept', 'emotion', 'subversion'];

    const pool = [...NAMES];
    for (let i = pool.length - 1; i > 0; i--) {
      const j = Math.floor(r() * (i + 1));
      [pool[i], pool[j]] = [pool[j], pool[i]];
    }
    const [a, b, c] = pool;
    const place = pick(r, ['城西旧宅', '临街旧铺', '临河的驿站', '没有招牌的药铺', '废弃的祠堂', '城南的旧戏楼']);
    const cost = pick(r, ['十年阳寿', '一段最重要的记忆', '一个名字', '回到故乡的资格', '最后一件信物']);
    const want = pick(r, ['把日子过回原样', '找回一个人', '弄清那晚发生了什么', '守住一件东西', '把欠的债还清']);
    const second = pick(r, ['沈渡', '裴照', '陆停舟', '谢无咎']) === a ? b : pick(r, ['沈渡', '裴照', '陆停舟', '谢无咎']);
    const rot = (arr, k) => arr[(Math.abs(Number(extra.variation || 1)) + k) % arr.length];

    const templates = {
      concept: () => ({
        name: rot(['换命', '代价', '缺口', '典当', '赊账', '尾款', '旧印', '第三笔'], 0),
        logline: `${lead}${a}很快发现：规则允许你做任何事，只要付得起${cost}。`,
        hook: pick(r, ['第三次交易之后，他忘了自己为什么来。', `${a}在账本上看见了自己的名字。`, `有人替他付过一次账，代价还没到。`]),
        tone: '冷峻、强设定',
        why: '一个可量化代价的核心设定，能持续产出冲突与升级。',
      }),
      emotion: () => ({
        name: rot(['余温', '归期', '未寄出的信', '灯下', '长夜', '回信', '等一个人', '旧照片'], 1),
        logline: `${lead}${a}只想${want}，可${place}里每个人都记得那件事。`,
        hook: pick(r, ['她要守住的不是秘密，是一个人。', '所有人都劝他别再问了，除了那个不该出现的人。']),
        tone: '克制、余味长',
        why: '关系与秘密提供长期情绪张力，适合中长篇。',
      }),
      subversion: () => ({
        name: rot(['知局者', '最后一页', '反派席位', '配角起义', '剧透者', '倒着走的人', '第二稿'], 2),
        logline: `${lead}所有人都以为${a}是棋子，只有他知道剧本的最后一页。`,
        hook: '他要在必败的结局里，救下一个不该活的人。',
        tone: '悲壮、反类型',
        why: '视角反转带来差异化记忆点，但要求人物更强。',
      }),
      ensemble: () => ({
        name: rot(['五份证词', '同一条街', '三个夜晚', '六个证人', '各说各话', '街坊'], 3),
        logline: `${lead}同一件事，五个人给出五个版本；${a}的说法是唯一对不上的那句。`,
        hook: pick(r, ['每个人都在保护另一个人。', `${second}说：那天夜里，街上只有三个人。`]),
        tone: '群像、冷峻',
        why: '多视角天然产生信息差与重读价值。',
      }),
      mystery: () => ({
        name: rot(['第一夜', '不在场', '第七个证人', '空格', '失踪的账页', '早到的钟'], 4),
        logline: `${lead}第一夜就死了一个人，而${a}有最完美的不在场证明。`,
        hook: pick(r, ['死者在前一天来找过他，留下一句没说完的话。', '监控里出现的，是三年前的他自己。']),
        tone: '悬疑、压迫',
        why: '开篇即事件，信息差驱动追更。',
      }),
      light: () => ({
        name: rot(['打烊之前', '小店奇谈', '今天也没关门', '赊一碗面', '隔壁的猫', '周一歇业'], 5),
        logline: `${lead}${a}只想把日子过稳，麻烦却总在下班前找上门。`,
        hook: '他只想把今天混过去，结果今天不放他走。',
        tone: '轻松、微暖',
        why: '单元剧结构好写，适合稳定更新。',
      }),
    };

    const directions = angleIds.map((id) => {
      const fn = templates[id] || templates.concept;
      return { angle: id, ...fn() };
    });
    // 同一批里避免出现重复类型（旧卡片没有 angle 时可能全落到 concept）
    const fallback = ['concept', 'emotion', 'subversion', 'ensemble', 'mystery', 'light'];
    const used = new Set();
    for (const d of directions) {
      if (used.has(d.angle)) {
        const alt = fallback.find((x) => !used.has(x));
        if (alt) d.angle = alt;
      }
      used.add(d.angle);
    }
    return { directions };
  }

  if (task === 'bible' || task === 'bible_from_text') {
    const dir = extra.direction || {};
    const fromText = task === 'bible_from_text';
    const derived = fromText ? guessNames(extra.sample || '', 3) : [];
    const castNames2 = derived.length >= 2 ? derived : cast;
    const [A, B, C] = [castNames2[0], castNames2[1] || '沈渡', castNames2[2] || '阿箬'];
    const premise = String(extra.premise || project.premise || '').replace(/\s+/g, '');
    const core = premise.length > 34 ? `${premise.slice(0, 34)}……` : premise;
    const clause = premise.split(/[，,。；;]/).filter(Boolean).pop() || premise;
    const motif = (clause.replace(/^[我他她]/, '').trim() || premise).slice(0, 16);

    const inferAngle = (d) => {
      const s = `${d.name || ''}${d.tone || ''}${d.logline || ''}`;
      if (/情绪|余温|归期|未寄|信|守|靠近|重逢|暗恋/.test(s)) return 'emotion';
      if (/反套路|反派|棋子|剧本|最后一页|剧透|第二稿|知局/.test(s)) return 'subversion';
      if (/群像|证词|版本|同一条街|各说各话/.test(s)) return 'ensemble';
      if (/悬念|证人|不在场|第一夜|死|失踪/.test(s)) return 'mystery';
      if (/轻松|日常|打烊|小店|歇业/.test(s)) return 'light';
      return 'concept';
    };
    const angle = dir.angle || inferAngle(dir);

    const arcMap = {
      concept: '从"只信交易"到"愿意为一个人破例"',
      emotion: '从"把话咽回去"到"当面把话说完"',
      subversion: '从"按剧本走"到"自己写最后一页"',
      ensemble: '从"只信自己看见的"到"接受另一种证词"',
      mystery: '从"要一个答案"到"承担答案的代价"',
      light: '从"把麻烦挡在门外"到"允许别人进来"',
    };
    const desireMap = {
      concept: '付清一笔不该由他付的账',
      emotion: '留住一个正在离开的人',
      subversion: '改掉一个已经写好的结局',
      ensemble: '证明自己没有说谎',
      mystery: '找出那一晚真正发生了什么',
      light: '把日子安稳地过下去',
    };
    const flawMap = {
      concept: '把所有人当筹码',
      emotion: '用沉默代替解释',
      subversion: '以为自己能控制代价',
      ensemble: '只相信自己看见的版本',
      mystery: '不肯放过任何一个细节',
      light: '什么忙都答应',
    };
    const voiceMap = {
      concept: '话少，句短，习惯用反问收尾',
      emotion: '语气平和，关键处停顿',
      subversion: '爱用条件句，像在推演',
      ensemble: '反复确认"你确定吗"',
      mystery: '问句多，回答短',
      light: '絮叨，爱打岔',
    };

    const base = {
      logline: dir.logline || (premise ? `${premise.slice(0, 40)}${premise.length > 40 ? '……' : ''}` : `${A}在${title}的世界里，用一次背叛换回一个真相。`),
      protagonist: {
        name: A, desire: desireMap[angle], flaw: flawMap[angle],
        arc: arcMap[angle], voice: voiceMap[angle],
        voiceCard: angle === 'emotion'
          ? { rhythm: '中长句，关键处停顿', lexicon: '日常词，少用术语', address: '叫对方全名', tics: ['你先别急', '我不是这个意思'], taboo: '不提当年那封信', subtext: '关心说成责备', sample: '你先别急，我不是来要一个答案的。' }
          : angle === 'subversion'
            ? { rhythm: '短句，爱用条件句', lexicon: '推演词、数字', address: '直呼其名，不加敬称', tics: ['如果我没算错', '那就还有第三种走法'], taboo: '不提自己改过剧本', subtext: '用推演掩盖恐惧', sample: '如果我没算错，你还有第三种走法。' }
            : { rhythm: '话少，句短，结尾常反问', lexicon: '交易行话', address: '称对方"客官"', tics: ['按规矩来', '你确定？'], taboo: '不提自己的当票', subtext: '越在意越谈钱', sample: '按规矩来。你确定要当这个？' },
      },
      cast: [
        { name: B, role: angle === 'subversion' ? '剧本里的必死者' : '对手/镜像', desire: '守住自己相信的秩序', flaw: '不肯承认自己错了', voice: '温和但不容置疑',
          voiceCard: { rhythm: '长句，层层递进', lexicon: '书面语、规则术语', address: '称对方"你"，从不称名', tics: ['规矩就是规矩', '我是在帮你'], taboo: '不谈自己破过例', subtext: '用道理压人', sample: '规矩就是规矩，我是在帮你。' } },
        { name: C, role: '同伴', desire: '被看见', flaw: '过度讨好', voice: '话多，爱问为什么',
          voiceCard: { rhythm: '碎句，抢话', lexicon: '口语、感叹词', address: '叫哥/姐或外号', tics: ['为什么呀', '我就说嘛'], taboo: '不提被丢下那次', subtext: '用热闹掩饰害怕', sample: '为什么呀？我就说嘛，他肯定知道。' } },
      ],
      castNames: [A, B, C],
      rulebook: {
        principles: [
          '规则必须以文字张贴；完整朗读才生效。',
          '违反规则必须付出可见代价，代价不能免除。',
          '主角不能对玩家直接说出自己的规则身份。',
        ],
        terms: [
          { name: '破', definition: '读全并违反规则', cost: '失去一岁并掉对应部位', exception: '补全可阻止本次扣除', effects: [{ key: 'years', delta: -1, note: '每破一条规则' }] },
          { name: '补全', definition: '把缺失条款补完整，使本次破不成立', cost: '必须付出另一种代价，不能白拿', exception: '仅限缺句/缺字的条款', effects: [{ key: 'years', delta: null, dynamic: true, note: '补全的代价按缺失条款决定' }] },
          { name: '改', definition: '改写条款文字或标点', cost: '被判定新加则作废并倒扣一年', exception: '全场无人判定为新加时生效', effects: [{ key: 'years', delta: -1, note: '改写被判定为新加时倒扣' }] },
          { name: '抹', definition: '用另一条规则的破绽抹去残文', cost: '受同载限制；载体错则倒扣', exception: '同载条款可跨规则使用', effects: [{ key: 'years', delta: null, dynamic: true, note: '按被抹条款的代价倒扣' }] },
        ],
        state: [
          { key: 'years', label: '岁数', initial: '20', type: 'number', unit: '年', notes: '破规则 -1；归零触发转机' },
          { key: 'parts', label: '部位', initial: '未定', type: 'text', notes: '一条规则对应一个部位' },
          { key: 'rules', label: '规则状态', initial: '以正文为准', type: 'text', notes: 'active/broken/patched' },
        ],
        turnRule: '岁数归零 → 被抹去而非死亡；至少一人记得她且欠她一次选择时可回归，代价是失去一段相关记忆；每卷最多一次。',
        open: ['漏洞的具体利用方式可多解', '配角是否知情可随剧情变化', '转机的触发者可以换人'],
      },
      themeCard: {
        question: '当规则本身不公时，守规则还是救人？',
        lie: '只要把每一笔账算清，就不会再有人被亏欠。',
        truth: '账算得再清，也不能替一个人决定他该失去什么。',
        counter: '主角越是按规则赢，越接近变成规则的一部分。',
        cost: '每一次破例都要用一段记忆或一个关系来付账。',
        motifs: [
          { name: '当票', setup: '第一章柜台上那张写错名字的当票', recurrences: ['第3章', '第9章'], payoff: '终卷用当票赎回被抹去的记忆', meaning: '被记录下来的亏欠' },
          { name: '灯', setup: '雨夜里总有一盏灯逆着水走', recurrences: ['第5章'], payoff: '灯灭时主角第一次主动选择', meaning: '还有人记得' },
        ],
      },
    };

    if (fromText) {
      return {
        ...base,
        theme: '在已有的规则里，为自己争得一次选择。',
        worldRules: [
          core ? `「${core}」在正文中已经成立，后续不能推翻。` : '已有正文中的设定优先于新设定。',
          '人物的能力与信息范围不能超过前文已经展示的部分。',
          '已经发生的事件不可撤销，只能被重新解释。',
          '人物关系的变化必须有前文依据。',
          '新设定只能补充，不能与旧设定冲突。',
        ],
        conflict: `${A}想${desireMap[angle]}，但${B}掌握着前文里没有交出的那部分真相。`,
        mainline: [
          '第一幕：承接——延续前文的处境与未解决的矛盾。',
          '第二幕：加压——旧线索重新浮出，逼主角做选择。',
          '第三幕：代价——主角为选择付出前文已经埋下的代价。',
          '第四幕：落点——解决主线，保留一两个可继续的尾巴。',
        ],
        taboos: ['不推翻前文已发生的事件', '不新增与旧设定冲突的规则', '不让角色知道前文没给出的信息'],
        endingImage: '最后一页停在半句话上，剩下的由读者补完。',
      };
    }

    const variants = {
      concept: {
        theme: '任何得到都要标价：世界不是背景，是账本。',
        worldRules: [
          core ? `「${core}」是可执行的世界规则，不是隐喻；违反会当场反噬。` : '核心设定是可执行的规则，不是氛围描写。',
          '每一次获益都必须写明代价；代价可以延期，但不能免除。',
          '规则对所有人一致，差别只在谁付得起。',
          '知情者不能替别人付款，否则承受双倍反噬。',
          '已支付的代价不可撤销，只能转移给自愿承接者。',
          '第三笔交易由规则方定价，不接受讨价还价。',
        ],
        conflict: `围绕「${motif}」，${A}要${desireMap.concept}，而${B}手里正好有，条件是${A}替他做一件不能留名的事。`,
        mainline: [
          `第一幕：定价——「${motif}」第一次显形，主角看清规则，也第一次付不起。`,
          '第二幕：加价——他借别人的代价过关，债主换成了更难缠的人。',
          '第三幕：违约——他试图绕开规则，发现规则本身在等他违约。',
          '第四幕：清算——他必须选择：付清，或让别人替他付。',
        ],
        taboos: ['不写无代价的获得', '不临时新增规则救场', '不靠巧合免除代价', '不写降智的规则方'],
        endingImage: '账本最后一页只剩一行：已结清。',
      },
      emotion: {
        theme: '失去之后，人还能不能重新选择靠近。',
        worldRules: [
          '秘密一旦说出口，就会改变两个人的位置。',
          '承诺在说出口的那一刻生效，无法撤回。',
          '被伤害的人不会因为解释而复原，只能因为时间改变。',
          '记忆会美化缺席的人，也会丑化在场的人。',
          '关系的远近由行动决定，不由血缘或名分决定。',
        ],
        conflict: `「${motif}」把${A}和${B}重新绑在一起；${B}留下的条件是：${A}必须先承认那件事。`,
        mainline: [
          `第一幕：重逢——「${motif}」让两个人被迫重新共处，旧账被翻出。`,
          '第二幕：试探——每一次靠近都伴随一次退让与一次误解。',
          '第三幕：摊牌——秘密说出口，关系反而更远。',
          '第四幕：选择——不是和好，而是决定要不要继续。',
        ],
        taboos: ['不靠误会推动全部剧情', '不写无代价的和解', '不把配角当情感工具'],
        endingImage: '很多年后，她仍会在雨天多摆一副碗筷。',
      },
      subversion: {
        theme: '当棋子知道自己在棋盘上，规则还成立吗。',
        worldRules: [
          '主角知道一部分"剧本"，但每次改变都会让另一处更糟。',
          '预知只能看到结果，看不到代价。',
          '局内人无法直接说出真相，只能通过行动暗示。',
          '改变关键节点会让原本的盟友变成敌人。',
          '结局可以被推迟，不能被取消。',
        ],
        conflict: `「${motif}」其实是一份写好的剧本；${A}要救${B}，但${B}正是剧本里必须死的那个人。`,
        mainline: [
          `第一幕：知情——「${motif}」让主角发现自己记得"还没发生"的事。`,
          '第二幕：改线——他救下一个人，另一个人因此陷入更糟的处境。',
          '第三幕：反噬——他意识到自己也是剧本的一部分。',
          '第四幕：重写——他选择改掉结局，而不是改掉某个人。',
        ],
        taboos: ['不写全知全能', '不让预知免费', '不靠新设定翻盘', '不写无代价的改命'],
        endingImage: '最后一页被撕掉了，剩下的空白由他自己写。',
      },
      ensemble: {
        theme: '同一件事，谁有资格说自己看见的是真的。',
        worldRules: [
          '每个视角只掌握一部分事实，且都真诚地相信自己是对的。',
          '关键事件至少有三个版本，彼此矛盾但不能同时为假。',
          '人物会为自己的立场修改记忆。',
          '信息在传递中必然损耗，损耗方向与人物的利益一致。',
          '真相只在多方证词交叉处成立。',
        ],
        conflict: `「${motif}」之后，${A}和${B}对同一晚的描述完全相反，而${C}拒绝作证。`,
        mainline: [
          `第一幕：事件——「${motif}」发生了，所有人都看见，却说法不一。`,
          '第二幕：证词——每个人的版本都成立，也都缺一块。',
          '第三幕：矛盾——两个人的证词在同一件物证上撞车。',
          '第四幕：交叉——真相不是谁对，而是谁在保护谁。',
        ],
        taboos: ['不写全知叙述者', '不靠巧合对齐证词', '不把群像写成工具人'],
        endingImage: '五个人站在同一条街上，没有一个人抬头看同一盏灯。',
      },
      mystery: {
        theme: '真相不是被藏起来，是被所有人共同忽略。',
        worldRules: [
          '所有异常必须在同一套物证规则下可解释。',
          '凶手必须在开场前出现至少一次。',
          '每条线索至少被两个人物接触过。',
          '隐瞒信息的人物必须有独立动机，不能只为误导读者。',
          '时间线以可验证的物件为准，不以口供为准。',
        ],
        conflict: `「${motif}」的第一夜就死了人；${A}要在下一次出事前证明${B}无罪，但所有证据都指向${B}。`,
        mainline: [
          `第一幕：案发——「${motif}」的第一夜，一个人死了，所有不在场证明都太完美。`,
          '第二幕：追查——每查一层，证词就少一个可信的人。',
          '第三幕：反转——真正的线索来自最早被忽略的细节。',
          '第四幕：落点——抓住凶手，也付出无法挽回的代价。',
        ],
        taboos: ['不写凭空出现的线索', '不让凶手在结尾才登场', '不靠巧合破案', '不写警察降智'],
        endingImage: '案卷合上时，窗外正好天亮，没有人觉得轻松。',
      },
      light: {
        theme: '把一件小事做好，也要和世界讲价。',
        worldRules: [
          '麻烦总在收工前出现，且不能靠钱解决。',
          '熟客的请求不能拒绝，但可以讲条件。',
          '每一章解决一件小事，留下一个小尾巴。',
          '人物的能力有限，解决问题靠人情与手艺。',
          '坏事不会突然消失，只会被换一种方式接受。',
        ],
        conflict: `「${motif}」的日常里，${A}只想安稳过完这一季，可${B}带来的麻烦正好卡在他最不擅长的部分。`,
        mainline: [
          `第一幕：日常——「${motif}」照旧发生，只是多了一个不好拒绝的请求。`,
          '第二幕：小麻烦——麻烦不大，但每解决一次就多一个关系。',
          '第三幕：人情——主角不得不动用自己最不想动用的关系。',
          '第四幕：收束——事情解决了，日子继续，留下一个下次的由头。',
        ],
        taboos: ['不写灭世危机', '不靠天降贵人', '不把日常写成流水账'],
        endingImage: '打烊之后，两个人把最后一只碗洗完，谁也没提明天。',
      },
    };

    return { ...base, ...(variants[angle] || variants.concept) };
  }
  if (task === 'volumes') {
    const bible = project.bible || {};
    const A = bible.protagonist?.name || cast[0];
    const B = bible.cast?.[0]?.name || cast[1] || '沈渡';
    const C = bible.cast?.[1]?.name || cast[2] || '阿箬';
    const mainline = (bible.mainline || []).filter(Boolean);
    const rules = (bible.worldRules || []).filter(Boolean);
    const flaw = bible.protagonist?.flaw || '把所有人当棋子';
    const desire = bible.protagonist?.desire || '拿回被夺走的东西';
    const conflict = bible.conflict || project.premise || '主角必须在自己与另一个人之间做选择';
    const ending = bible.endingImage || '雪停之后，空荡的院子里只剩一把没人坐的椅子。';

    const total = project.lengthPlan?.targetChapters || 40;
    const vols = project.lengthPlan?.volumes || 4;
    const per = Math.max(3, Math.ceil(total / vols));
    const cn = ['一', '二', '三', '四', '五', '六', '七', '八'];
    const volNames = ['入局', '借势', '反噬', '抉择', '余波', '回响', '终局', '后记'];
    const stripAct = (s) => String(s).replace(/^第[一二三四五六七八九十]+幕[：:]\s*/, '');

    return {
      volumes: Array.from({ length: vols }, (_, i) => {
        const act = mainline[i] || `第${i + 1}阶段：冲突升级，代价变重`;
        const next = mainline[i + 1] || ending;
        return {
          n: i + 1,
          title: `第${cn[i] || i + 1}卷　${volNames[i] || '余波'}`,
          goal: stripAct(act),
          themeStage: i === 0 ? '正题' : (i === vols - 1 && vols >= 3 ? '合题' : '反题'),
          ladder: [
            `察觉规则：${truncate(rules[0] || conflict, 26)}`,
            `${A}试图绕开代价，第一次失败`,
            `找到缝隙：${truncate(rules[1] || '代价可以转移，但不能免除', 24)}`,
            `用缝隙换到筹码，${B}正面介入`,
            `筹码反噬：${truncate(rules[2] || '已付的代价不可撤销', 24)}`,
          ],
          keyEvents: [
            `${A}为了${desire}，第一次主动使用规则`,
            `${B}拿「${truncate((project.bible?.logline || project.premise || '').split(/[，,。；;]/).filter(Boolean).pop() || '', 16)}」逼${A}表态`,
            `${A}的缺陷「${flaw}」让${C}付出代价并离开`,
            `主角亲手打破自己定下的规矩，规则方第一次现身`,
          ],
          endHook: stripAct(next),
          foreshadows: [`卷${i + 1}伏笔：${truncate(rules[i % Math.max(1, rules.length)] || '规则的另一面', 28)}`],
          fromChapter: i * per + 1,
          toChapter: Math.min(total, (i + 1) * per),
          plannedChapters: Math.min(per, total - i * per),
        };
      }),
    };
  }

  if (task === 'outline_logic_review') {
    return { issues: [] };
  }

  if (task === 'outline' || task === 'outline_rule_repair' || task === 'outline_narrative_repair' || task === 'outline_logic_repair') {
    const n = chapter.n || 1;
    const bible = project.bible || {};
    const A = bible.protagonist?.name || cast[0];
    const B = bible.cast?.[0]?.name || cast[1] || '沈渡';
    const C = bible.cast?.[1]?.name || cast[2] || '阿箬';
    const rules = (bible.worldRules || []).filter(Boolean);
    const flaw = bible.protagonist?.flaw || '把所有人当棋子';
    const desire = bible.protagonist?.desire || '拿回被夺走的东西';
    const conflict = bible.conflict || project.premise || '主角必须在两件事之间做选择';
    const taboos = (bible.taboos || []).filter(Boolean);
    const vol = (project.volumes || []).find((v) => n >= v.fromChapter && n <= v.toChapter) || project.volumes?.[0] || {};
    const rule1 = truncate(rules[0] || '任何获益都必须付出代价', 30);
    const rule2 = truncate(rules[1] || '代价可以转移，但不能免除', 30);
    const volGoal = truncate(vol.goal || '让主角失去退路', 28);
    const premiseText = bible.logline || project.premise || '';
    const clause = premiseText.split(/[，,。；;]/).filter(Boolean).pop() || premiseText;
    const motif = (clause.replace(/^[我他她]/, '').trim() || premiseText).slice(0, 16);

    const beats = [
      {
        pov: A,
        place: pick(r, ['临街旧铺', '城西旧宅', '断桥驿站', '废弃的祠堂', '河埠头']),
        time: pick(r, ['子时', '黄昏', '天将亮时']),
        goal: `${A}要${desire}`,
        obstacle: `规则${rule1.startsWith('「') ? rule1 : `「${rule1}」`}挡在前面`,
        turn: `${B}点破${A}的缺陷：${flaw}`,
        valueBefore: '以为只要照规矩办事就安全',
        valueAfter: '发现规矩本身在等人犯错',
        exit_hook: pick(r, [`${A}在账本上看见了自己的名字`, `门外有人轻声说：别回头`, `灯灭的一瞬，屋里多了一个人的呼吸`]),
      },
      {
        pov: A,
        place: pick(r, ['后巷', '当铺内室', '回程的桥头', '没有招牌的药铺']),
        time: pick(r, ['稍后', '半个时辰后']),
        goal: `围绕「${motif}」核实被隐瞒的那一半`,
        obstacle: `${B}开出的条件触犯规则${rule2.startsWith('「') ? rule2 : `「${rule2}」`}`,
        turn: `${A}发现自己也被算进了代价`,
        valueBefore: '想查出是谁在背后做局',
        valueAfter: '意识到自己也是账上的一笔',
        exit_hook: pick(r, [`${C}留下一句没说完的话就走了`, `远处传来一声钟响，早了半个时辰`]),
      },
      {
        pov: A,
        place: pick(r, ['城门下', '河埠头', '一间没有招牌的药铺', '当铺后院']),
        time: pick(r, ['天将亮时', '后半夜']),
        goal: `把线索交给${C}，换${B}一个承诺`,
        obstacle: `${C}已经知道得太多，规则不允许他再开口`,
        turn: `规则方第一次直接介入，${A}的旧账被翻出`,
        valueBefore: '还有可以交换的筹码',
        valueAfter: '筹码变成了别人手里的把柄',
        exit_hook: pick(r, [`河面上浮起一盏灯，逆着水走`, `她在袖子里摸到一张不属于自己的当票`]),
      },
    ];

    // 标题按"场景 + 词池"生成，并对全书已有标题查重，避免 50 章里出现同名章节
    const used = new Set((project.chapters || [])
      .filter((m) => m.n !== n && m.title && !/^第\d+章$/.test(m.title))
      .map((m) => m.title));
    const placeShort = (beats[0].place || '旧地')
      .replace(/的/g, '')
      .replace(/^(雨夜|城西|废弃|断桥|没有招牌|回程|一间)/, '')
      .slice(-3) || '旧地';
    const words = ['旧账', '空院', '来客', '夜行', '断契', '回声', '加价', '清算', '换命', '尾款', '余温', '灯下', '缺页', '旧印', '空席', '错认', '门槛', '风声', '迟到的信', '第三笔', '未寄', '暗号'];
    let title = '';
    for (const w of words) {
      const cand = `${placeShort}·${w}`;
      if (!used.has(cand)) { title = cand; break; }
    }
    if (!title) {
      let i = 2;
      while (used.has(`${placeShort}·旧账（${i}）`)) i++;
      title = `${placeShort}·旧账（${i}）`;
    }

    return {
      title,
      purpose: `推进卷目标：${volGoal}；本章让${A}围绕核心矛盾做一次选择，并撞上规则${rule1.startsWith('「') ? rule1 : `「${rule1}」`}。`,
      beats,
      cast: [A, B],
      mustInclude: [
        `明确体现一条世界规则：${rule1}`,
        `主角缺陷的一次具体表现：${flaw}`,
      ],
      mustAvoid: [...taboos.slice(0, 2), '不要出现新的人名'],
      targetWords: project.lengthPlan?.wordsPerChapter || 2400,
      hookType: '悬念+信息',
      themeMove: bible.themeCard ? {
        beliefTested: `相信${rule1.startsWith('「') ? rule1 : `「${rule1}」`}能保护人`,
        choice: `${A}选择先救人，再补手续`,
        cost: '欠下规则方一笔说不清的账',
        motif: '当票',
        question: '守规矩和救人，哪一个才算负责？',
      } : null,
      ruleOps: bible.rulebook && n === 1 ? [{ rule: '操作·破', op: '破', target: '第一条规则', cost: '失去一岁', state: 'years 20→19' }] : [],
      stateDelta: bible.rulebook && n === 1 ? [{ key: 'years', change: '20→19', reason: '破了第一条规则，按规则扣一岁' }] : [],
    };
  }

  if (task === 'theme_instant') {
    // 随机主题 → 书名 + 一句话设定（Mock：截主题核心词做书名，保证核心词被书名覆盖）
    const raw = String(ctx.theme || '').trim();
    const core = raw.replace(/[，。！？、；：“”"'‘’（）()\[\]【】—\-·.,;:?!《》「」『』\s]/g, '').slice(0, 16);
    const style = ctx.titleStyle || 'hybrid';
    const size = style === 'classic' ? Math.min(6, core.length) : Math.max(10, Math.min(16, core.length));
    const title = core.slice(0, size) || '无名主题';
    const premise = `${core}。这条规则每次生效，都要拿一样舍不得的东西来换。`;
    const anchors = core.length >= 4 ? [core.slice(0, 2), core.slice(2, 4)] : core.length ? [core.slice(0, 1)] : [];
    return { title, premise, reason: 'Mock 演练：书名直接保留主题的核心词，设定只留一个规则和一个代价。', anchors };
  }

  if (task === 'naming_instant') {
    const mode = ctx.mode || 'full';
    const current = ctx.current || {};
    const titleStyle = ctx.titleStyle || 'hybrid';
    // suspense 是悬疑的旧别名，两个 id 共用同一套词库
    const bank = MOCK_NAMING[ctx.genre] || (ctx.genre === 'suspense' ? MOCK_NAMING.mystery : MOCK_NAMING.xuanhuan);
    const n = Math.max(1, Math.min(8, Number(ctx.count) || 3));
    const used = new Set((ctx.usedTitles || []).map((x) => String(x)));

    // 长名：同一个处境配三种句式，每种句式各带一个结果和代价 → 每个处境出 3 张不重复的卡
    const TPL = [
      {
        title: (e, rr) => `被${e}后，我${rr}`,
        theme: (e, rr, tail) => `他被${e}，非但没有落魄，反而${rr}。${tail}`,
        shape: '被X后，我Y（处境跌到底 + 反差结果）',
        reason: (e, rr) => `“被${e}后”把处境压到最低，“${rr}”给出反差结果，钩子一眼可见。`,
      },
      {
        title: (e, rr) => `${e}那年，我${rr}`,
        theme: (e, rr, tail) => `${e}那年，他${rr}，从此麻烦不断。${tail}`,
        shape: 'X那年，我Y（时间锚点 + 反差结果）',
        reason: (e, rr) => `“${e}那年”用时间锚点开场，“${rr}”出人意料，读者想知道那一年发生了什么。`,
      },
      {
        title: (e, rr) => `被${e}，我反而${rr}`,
        theme: (e, rr, tail) => `被${e}之后，他偏偏${rr}。${tail}`,
        shape: '被X，我反而Y（否定预期 + 反差结果）',
        reason: (e, rr) => `“反而”直接点出预期落空，“${rr}”越离谱，越想知道他怎么收场。`,
      },
    ];
    const longs = [];
    for (const u of bank.units) {
      TPL.forEach((t, k) => {
        const rr = u.r[k];
        if (!rr) return;
        const title = t.title(u.e, rr);
        if (title.length < 10 || title.length > 16) return;
        longs.push({
          theme: t.theme(u.e, rr, u.tail[k]),
          title,
          premise: `被${u.e}之后，${u.cost[k]}`,
          reason: t.reason(u.e, rr),
          tags: [bank.label, ...bank.motifs.slice(0, 2)],
          gene: { shape: t.shape, motifs: [...bank.motifs], conflict: u.cost[k], tone: bank.tone },
        });
      });
    }
    const shorts = bank.short.map(([title, premise]) => ({
      theme: premise,
      title,
      premise,
      reason: `“${title}”用具体意象留白，读一遍就能复述处境，符合古典克制。`,
      tags: [bank.label, ...bank.motifs.slice(0, 2)],
      gene: { shape: '意象 + 反转留白', motifs: [...bank.motifs], conflict: premise, tone: '克制/留白' },
    }));
    const pick = (list, offset) => {
      const available = list.filter((x) => !used.has(x.title));
      const source = available.length ? available : list;
      const item = source[(Math.floor(r() * source.length) + offset) % source.length];
      used.add(item.title);
      return item;
    };
    const candidates = Array.from({ length: n }, (_, i) => {
      const useShort = titleStyle === 'classic' || (titleStyle === 'hybrid' && i % 3 === 2);
      const x = pick(useShort ? shorts : longs, i);
      return {
        seedId: `mock_${i}`,
        usedSeedIds: ctx.recipes?.[i]?.seedIds || [`mock_${i}`],
        recipe: ctx.recipes?.[i]?.parts || [],
        theme: mode === 'title' ? (current.theme || x.theme) : x.theme,
        title: mode === 'premise' ? (current.title || x.title) : x.title,
        premise: mode === 'title' ? (current.premise || x.premise) : x.premise,
        reason: x.reason, tags: x.tags, gene: x.gene,
      };
    });
    return { candidates };
  }

  if (task === 'naming_trend') {
    return {
      genes: [
        {
          shape: '把代价写进书名', motifs: ['旧账', '温度', '名字'],
          conflict: '每用一次能力，就失去一段与某人的记忆', tone: '冷峻/古风',
          examples: [{ title: '借温的人', premise: '他把剑温借给仇人，每借一次就少半境。' }],
          tags: ['记忆', '账本'], affinity: { genres: ['xuanhuan'], platforms: ['qidian'] },
        },
        {
          shape: '用数字做倒计时', motifs: ['三日', '腰牌', '断剑'],
          conflict: '期限到之前必须交出最不想交的东西', tone: '紧绷',
          examples: [{ title: '三日期满', premise: '令期只剩三日，交剑可活，交名可死。' }],
          tags: ['期限', '剑'], affinity: { genres: ['xianxia'], platforms: ['qidian'] },
        },
        {
          shape: '用身份反差制造钩子', motifs: ['杂役', '剑冢', '名册'],
          conflict: '最低身份的人握着最高权限，每用一次就被记成另一个人', tone: '反讽',
          examples: [{ title: '册外之人', premise: '名册上没有他的名字，令上却写着他的价。' }],
          tags: ['身份', '名册'], affinity: { genres: ['xuanhuan'], platforms: ['fanqie'] },
        },
        {
          shape: '用问题做书名', motifs: ['血纹', '账页', '名字'],
          conflict: '查别人的账，最后查到自己是账', tone: '悬疑',
          examples: [{ title: '垫账人', premise: '他查别人的账，最后查到自己是那笔账。' }],
          tags: ['账', '悬念'], affinity: { genres: ['mystery'], platforms: ['zhihu'] },
        },
      ],
    };
  }

  if (task === 'theme_pool') {
    const genres = extra.genres?.length ? extra.genres : ['xuanhuan'];
    const platforms = extra.platforms?.length ? extra.platforms : ['qidian'];
    const n = Math.min(30, Math.max(1, Number(extra.count) || 20));
    const axes = ['规则', '记忆', '身份', '交易', '复仇', '家庭', '阶层', '生死', '秘密', '传承'];
    const wants = ['把日子过回原样', '找回一个人', '守住一件东西', '查清一桩旧事', '替家人赎罪', '离开小镇', '证明自己没疯'];
    const costs = ['十年的阳寿', '一段最重要的记忆', '一个名字', '回乡的资格', '最后一件信物', '全部积蓄', '唯一的证人'];
    const suffixes = ['之外', '的账', '七日', '纪', '背面'];
    const themes = [];
    const seen = new Set();
    for (let i = 0; i < n; i++) {
      const axis = axes[i % axes.length];
      const who = NAMES[i % NAMES.length];
      const want = pick(r, wants);
      const cost = pick(r, costs);
      const base = `当${axis}可以被买卖，${who}想${want}，底线还剩多少？`;
      let theme = base;
      let k = 1;
      while (seen.has(theme)) theme = `${base}（${++k}）`;
      seen.add(theme);
      themes.push({
        theme,
        title: `${axis}${pick(r, suffixes)}`.slice(0, 6),
        premise: `${who}想${want}，代价是${cost}；${axis}这条规则背后，一直有人在记账。`,
        genre: genres[i % genres.length],
        platforms: [platforms[i % platforms.length]],
        tags: [axis, '代价'],
      });
    }
    return { themes };
  }

  if (task === 'review') {
    const text = String(ctx.chapter?.text || '');
    const pool = sentences(text).filter((s) => s.length >= 10 && s.length <= 56);
    const pickText = () => (pool.length ? pool[Math.floor(r() * pool.length)] : (text.slice(0, 30) || '（正文为空）'));
    const score = () => 3 + Math.floor(r() * 3);
    return {
      scores: {
        coherence: score(), character: score(), style: Math.min(5, score()),
        instruction: 3 + Math.floor(r() * 2), readability: score(), theme: score(),
      },
      issues: [
        {
          type: 'character', severity: 'medium',
          quote: pickText(),
          why: '此处只有动作，没有体现主角"话少但会用反问"的声线；遮住人名也能被任何角色使用。',
          fix: '在动作后补一句短反问，例如"你确定要问下去？"，保持她的锋利。',
        },
        {
          type: 'style', severity: 'low',
          quote: pickText(),
          why: '开篇连续环境描写，信息密度偏低，进入人物目标偏慢。',
          fix: '砍掉一句环境描写，直接进入人物动作或对话。',
        },
        {
          type: 'style', severity: 'high',
          quote: '这句话在正文里并不存在，用来验证引文核验。',
          why: '（Mock 演示）引文核验应把这条判为未核验，并且不进入自动修复。',
          fix: '无需修复；这是一条故意编造的引文。',
        },
      ],
      verdict: '大方向可用，需修两处：人物语气与一处开篇节奏。',
    };
  }

  if (task === 'reader') {
    const t = String(ctx.chapter?.text || '');
    const quote = t.replace(/\s+/g, '').slice(60, 96) || '这一段';
    return {
      immersion: 4, continueReading: 4, skimRisk: 2, payoff: 3,
      themeRecall: '主角想守住自己相信的东西，但这一章的选择让他付出了代价。', themeQuestion: '规则能不能保护人，还是只会吃人？',
      skimAt: [quote],
      liked: ['章末的钩子让人想翻下一页'],
      advice: ['开头可以直接进入冲突，少铺环境', '让配角说话更像自己的口癖', '中段有一处解释过多，改成动作'],
      verdict: '会追，但第一章需要再快一点。',
    };
  }

  if (task === 'deai') {
    const paras = extra.paragraphs || [];
    const rewrites = paras.map((p) => {
      let t = String(p.text || '')
        .replace(/仿佛|犹如|宛如|一丝|微微|轻轻|淡淡|似乎|不由得|不禁|忍不住|眼中闪过|心中涌起|五味杂陈|说不出话|空气凝固|深吸一口气|沉默片刻|指尖泛白|嘴角勾起|意味深长|不易察觉/g, '')
        .replace(/那一刻[^。！？]*?(意识到|明白|懂了)[^。！？]*。/g, '他停了一下。');
      t = t.replace(/[，。]{2,}/g, '。').trim();
      if (t === p.text) t = `${t} 门外的脚步声停了一下。`;
      return { index: p.index, text: t };
    });
    return { rewrites, note: '去掉套话，补了动作与声音' };
  }

  if (task === 'judge_drafts') {
    const drafts = extra.drafts || [];
    return {
      chosen: 1,
      reason: '第1稿的情节推进更完整，章末钩子更明确。',
      ranking: drafts.map((d, i) => ({ index: d.index || i + 1, score: Math.max(2, 4.5 - i * 0.5), note: '可用' })),
    };
  }

  if (task === 'characters') {
    const names = guessNames(extra.sample || '', 5);
    const traits = [['克制', '记仇', '重诺'], ['谨慎', '多疑', '护短'], ['直率', '冲动', '讲义气'], ['冷静', '算计', '不甘'], ['温吞', '固执', '心软']];
    return {
      characters: (names.length ? names : ['林砚', '沈渡']).map((name, i) => ({
        name,
        role: i === 0 ? '主角' : ['对手', '同伴', '导师', '阻碍者'][i - 1] || '角色',
        desire: ['拿回被夺走的东西', '守住自己定下的规矩', '被看见', '找到一个答案', '活下去'][i % 5],
        flaw: ['把所有人当棋子', '不肯承认自己错了', '过度讨好', '不肯求助', '过度警觉'][i % 5],
        voice: ['话少，句短，习惯用反问收尾', '温和但不容置疑', '话多，爱问为什么', '用条件句说话', '常提"那时候"'][i % 5],
        traits: traits[i % traits.length],
      })),
    };
  }

  if (task === 'adversary') {
    const text = ctx.chapter?.text || '';
    const pool = sentences(text).filter((s) => s.length >= 10 && s.length <= 56);
    const pickText = () => (pool.length ? pool[Math.floor(r() * pool.length)] : (text.slice(0, 30) || '（正文为空）'));
    const score = () => 2 + Math.floor(r() * 4);
    return {
      scores: {
        coherence: score(), character: score(), style: 3 + Math.floor(r() * 2),
        instruction: 2 + Math.floor(r() * 3), readability: 3 + Math.floor(r() * 2), theme: 2 + Math.floor(r() * 3),
      },
      issues: [
        {
          type: 'coherence', severity: 'high',
          quote: pickText(),
          why: '这句话之前缺少一个"她为什么会在这里"的动机交代，读者会感到人物被剧情推着走。',
          fix: '在此前补半句明确动机，或删掉这句解释、用动作带出。',
        },
        {
          type: 'character', severity: 'medium',
          quote: pickText(),
          why: '此处语气偏软，与人物卡"话少、用反问收尾"的锋利感不符。',
          fix: '改成一句短反问，或让沉默承担情绪，不要补解释。',
        },
      ],
      verdict: '最该先补的是动机链：本章至少有一处人物行动缺少前因。',
    };
  }

  if (task === 'third_vote') {
    const dims = extra.disputedDims?.length ? extra.disputedDims : ['coherence'];
    const scores = {};
    for (const d of dims) scores[d] = 3;
    return {
      scores,
      issues: [],
      adjudication: dims.map((d) => ({ dimension: d, reason: 'Mock 第三票：两侧各有道理，按正文证据取中间判断。' })),
      verdict: '第三票已复核争议维度。',
    };
  }

  if (task === 'chronicle') {
    const n = chapter.n || 1;
    return {
      summary: `第${n}章：${cast[0]}在${chapter.outline?.beats?.[0]?.place || '旧宅'}追查线索，被${cast[1]}以条件相逼；她付出代价换到一条信息，却发现信息指向一个已死之人。章末出现新的威胁。`,
      beatsDone: (chapter.outline?.beats || []).map((b) => b.goal || '推进'),
      cast: cast.slice(0, 2),
      stateDelta: [
        `${cast[0]} 获得：${pick(r, ['一条关于纹样的线索', '一枚旧印', '一张不属于自己的当票'])}`,
        `${cast[0]} 失去：${pick(r, ['一样抵押物', '十年的阳寿', '一个可以回去的地方'])}`,
        `与${cast[1]}的关系：${pick(r, ['由交易转为互相试探', '从对手变成暂时的同路人', '开始互相隐瞒'])}`,
      ],
      hook: chapter.outline?.beats?.slice(-1)[0]?.exit_hook || '新威胁出现',
      canonAdd: [
        { kind: 'place', title: chapter.outline?.beats?.[0]?.place || '旧宅', body: '常年不见阳光，梁上挂着褪色的符纸，空气里有陈墨与药味。', tags: ['场景', '常驻'] },
      ],
      foreshadowAdd: [
        { clue: '旧物上的纹样', plantedCh: n, dueCh: n + 8 },
      ],
      promises: [
        { action: 'open', kind: 'relationship', text: `第${n}章的约定：${cast[1]}替${cast[0]}查一件事`, dueCh: n + 4, cost: '欠对方一次不能拒绝的请求' },
      ],
      factsAdd: [
        { subject: cast[0], predicate: '位置', object: chapter.outline?.beats?.[0]?.place || '旧宅', chapter: n },
        { subject: cast[0], predicate: '持有', object: '旧印', chapter: n },
        { subject: cast[1], predicate: '关系', object: `与${cast[0]}互相试探`, chapter: n },
      ],
      factsRetire: [],
      timelineAdd: [
        {
          storyTime: `第${n}日 ${pick(r, ['夜', '黄昏', '天将亮时'])}`,
          chapter: n,
          event: pick(r, ['交换情报', '发现旧印', '当票被换', '与对手正面对峙', '追到一处空宅']),
          cause: pick(r, ['追查纹样', '核对账册', '寻找知情者']),
          effect: pick(r, ['得知知情者已死', '线索指向自己', '被对方先一步察觉', '拿到一件不该存在的东西']),
        },
      ],
    };
  }

  if (task === 'rewrite') {
    const original = extra.selection || '';
    const instruction = extra.instruction || '更克制';
    const sents = sentences(original);
    const rewritten = sents.map((s) =>
      s.replace(/心中五味杂陈|说不出话来|不由得|宛如实质/g, '').trim()
    ).filter(Boolean);
    const additions = {
      '更有张力': '空气像被谁按住，谁也不肯先松手。',
      '扩写': '窗外的雨声忽然大了，把两个人的呼吸都盖住。',
      '更口语': '“行吧，”她说，“你把话说完。”',
    };
    const base = rewritten.join('') || original;
    const add = additions[instruction] || '';
    return {
      text: add ? `${base}\n\n${add}` : base,
      note: `按“${instruction}”重写，保留原信息点与人物语气。`,
    };
  }

  if (task === 'title') {
    return { title: `${title}·第${chapter.n || 1}章` };
  }

  if (task === 'repair') {
    const issues = extra.issues || [];
    const flags = extra.flags || [];
    const text = String(extra.text || '');
    const count = (s) => text.split(s).length - 1;
    const first = issues.find((x) => x?.quote && count(x.quote) === 1);
    let quote = first?.quote || '';
    if (!quote) {
      const parts = [...text.matchAll(/[^。！？\n]{12,48}[。！？]?/g)].map((m) => m[0].trim());
      quote = parts.find((s) => s.length >= 12 && count(s) === 1) || '';
    }
    // 只有确定性缺失告警、没有引文问题时，mock 走 inserts 补写
    if (!issues.length && flags.length) {
      return {
        replacements: [],
        inserts: quote ? [{ after: quote, text: '他低头看了一眼，没再说话。', note: 'mock 补写缺失' }] : [],
      };
    }
    return {
      replacements: quote
        ? [{ quote, replacement: `${quote.replace(/[。！？]$/, '')}，他把话在舌尖压了一压。`, note: 'mock 定点修复' }]
        : [],
    };
  }

  if (task === 'reference_chunk') {
    const raw = String(extra.chunk || '').replace(/\s+/g, '');
    const quote = raw.slice(12, 28) || '这一段的主角做出选择';
    return {
      events: ['参考片段里的主角进入新场景，发现一条被隐藏的线索。', '对手先一步行动，主角被迫做出选择。'],
      characters: [{ name: cast[0] || '主角', role: '主角', want: '查明真相', flaw: '不肯求助', change: '开始主动布局' }],
      hooks: ['开篇抛出一个无法解释的异常', '用代价逼主角做选择'],
      themes: ['规则保护人，也限制人', '知道真相是否比活着更重要'],
      structure: ['开场钩子', '第一次升级'],
      style: '短句推进，对话承担信息释放，段落偏短。',
      evidence: [{ claim: '主角在异常面前被迫做选择', quote }],
      tags: ['悬疑', '成长'],
    };
  }

  if (task === 'reference_merge') {
    return {
      title: extra.title || '参考拆解',
      premise: '一个被规则困住的人，用一次次选择换回真相与自由。',
      core: '主角在看似稳定的规则里发现异常，追查线索时触动更大势力的利益；他一边付出代价，一边重新理解规则与人的关系，最终必须在保住身边人和揭开真相之间做出选择。',
      themes: ['规则既是保护也是束缚', '真相的代价', '人如何在限制中保留选择'],
      abilities: [{ name: '规则改写', summary: '主角能改标点与措辞，但每次改动都要付出身体或岁数代价', why: '能力有明确边界，适合连续制造选择', tags: ['规则', '代价'] }],
      narrative: [{ name: '信息差推进', pattern: '先让读者看到异常，再让角色逐步接近解释', effect: '持续制造想知道答案的动力' }],
      narrativeFragments: [{ name: '异常开场', pattern: '日常场景里出现一个无法解释的小异常', effect: '前三章快速建立悬念', tags: ['开场', '悬念'] }, { name: '代价选择', pattern: '角色在获得线索前必须先失去一样东西', effect: '让推进有重量', tags: ['选择', '代价'] }],
      viewpointFragments: [{ idea: '规则保护人，也限制人', use: '适合让反派也拥有正当理由', tags: ['主题'] }, { idea: '知道真相不一定比活着更好', use: '适合做中点反转的道德困境', tags: ['主题', '反转'] }],
      styleEssence: [{ name: '冷峻短句', pattern: '短句推进，信息分段释放，少形容词多动作', effect: '制造压迫感' }],
      structureRules: [{ name: '异常—试探—反噬', pattern: '先用小异常开场，再让主角主动试探，最后让规则反噬', effect: '三拍建立追读动力' }],
      characterRules: [{ name: '欲望先行', pattern: '人物登场先给一个具体目标，再给一个会害他的缺陷', effect: '让读者快速理解人物' }],
      memeRules: [{ name: '紧张后的短吐槽', timing: '高压场景结束后用一句短吐槽泄压', effect: '让读者喘口气', risk: '连续用会破坏紧张感' }],
      hookRules: [{ type: '悬念', entry: '从无法解释的异常切入', why: '信息差制造追读', when: '章首或章末' }],
      foreshadowRules: [{ rule: '三次埋点', setup: '同一物件在不同场景出现三次，每次含义变化', payoff: '卷末回收', risk: '只埋不收会变成废笔' }],
      hooks: [
        { type: '悬念', desc: '开篇出现无法解释的异常', why: '读者会想知道规则背后是谁在操控' },
        { type: '情绪', desc: '主角为救人放弃一次机会', why: '代价让选择变得可信' },
        { type: '反转', desc: '盟友其实是规则的一部分', why: '推翻前面的信任关系' },
      ],
      structure: ['开场钩子：异常出现', '第一次升级：主角主动试探', '中点反转：盟友立场变化', '高潮：规则代价兑现', '结尾：留下新的问题'],
      characters: [{ name: cast[0] || '主角', role: '主角', want: '查明真相', flaw: '不肯求助', arc: '从独自硬扛到学会借力' }],
      style: '短句、强钩子、对话推进，信息分段释放。',
      lessons: ['每章给一个可复述的钩子', '代价要具体，不能只写心理', '配角要有自己的目标'],
      avoid: ['不要靠临时新增规则救场', '不要让主角无代价地赢'],
      tags: ['悬疑', '规则', '成长'],
    };
  }

  if (task === 'rulebook_labels') {
    // 模拟“短标签 + 表现词”：去掉账本腔前缀/后缀，程度类状态补 3 个征兆词
    const states = project.bible?.rulebook?.state || [];
    const gauge = (s) => /^(档|级|层|度|成|分|率|指数|星|品)$/.test(String(s.unit || ''))
      || /(档|等级|程度|稳定|信任|亲密|士气|声望|疲劳|伤势|病情)$/.test(String(s.label || ''));
    return {
      state: states.map((s) => {
        let label = String(s.label || s.key)
          .replace(/(剩余|累计|当前|目标|已)/g, '')
          .replace(/(总数|数量|数|值)$/, '');
        if ([...label].length > 5) {
          const tail = label.split('的').pop();
          const tailLen = [...tail].length;
          label = tailLen >= 2 && tailLen <= 5 ? tail : [...label].slice(-5).join('');
        }
        if (!label) label = String(s.key);
        return {
          key: s.key,
          label,
          unit: String(s.unit || '').slice(0, 2),
          notes: String(s.notes || '').slice(0, 40),
          cues: gauge(s) ? ['气色', '脸色', '眼神'] : [],
        };
      }),
    };
  }

  if (task === 'rulebook' || task === 'rulebook_repair') {
    return {
      principles: [
        '规则必须以文字张贴；完整朗读才生效。',
        '违反规则必须付出可见代价，代价不能免除。',
        '主角不能对玩家直接说出自己的规则身份。',
      ],
      terms: [
        { name: '破', definition: '读全并违反规则', cost: '失去一岁并掉对应部位', exception: '补全可阻止本次扣除' },
        { name: '补全', definition: '把缺失条款补完整，使本次破不成立', cost: '必须付出另一种代价，不能白拿', exception: '仅限缺句/缺字的条款' },
        { name: '改', definition: '改写条款文字或标点', cost: '被判定新加则作废并倒扣一年', exception: '全场无人判定为新加时生效' },
        { name: '抹', definition: '用另一条规则的破绽抹去残文', cost: '受同载限制；载体错则倒扣', exception: '同载条款可跨规则使用' },
      ],
      state: [
        { key: 'years', label: '岁数', initial: '未定', notes: '破规则 -1；归零触发转机' },
        { key: 'parts', label: '部位', initial: '未定', notes: '一条规则对应一个部位' },
        { key: 'rules', label: '规则状态', initial: '以正文为准', notes: 'active/broken/patched' },
      ],
      turnRule: '岁数归零 → 被抹去而非死亡；至少一人记得她且欠她一次选择时可回归，代价是失去一段相关记忆；每卷最多一次。',
      open: ['漏洞的具体利用方式可多解', '配角是否知情可随剧情变化', '转机的触发者可以换人'],
    };
  }

  if (task === 'theme_card') {
    const bible = ctx.project?.bible || {};
    const A = bible.protagonist?.name || cast[0] || '主角';
    const flaw = bible.protagonist?.flaw || '把所有人当筹码';
    const theme = String(bible.theme || project.premise || '人在规则里为自己争一次选择');
    return {
      question: `${theme.replace(/[。！？]$/, '')}——这到底是保护，还是借口？`,
      lie: `${A}相信：只要赢下这一局，就能把${flaw}变成优点。`,
      truth: '赢和守住是两件事；有些东西一旦拿来交换，就再也赎不回来。',
      counter: `${A}每靠近答案一步，就更像自己反对的那个人。`,
      cost: `每次动用规则漏洞，都要用一段关系或一段记忆来付账。`,
      motifs: [
        { name: '当票', setup: '第一章柜台上那张写错名字的当票', recurrences: ['第2章', '第6章'], payoff: '终卷凭当票赎回被抹掉的记忆', meaning: '被记录下来的亏欠' },
        { name: '灯', setup: '雨夜里一盏逆着水走的灯', recurrences: ['第4章'], payoff: '灯灭时主人第一次主动选择', meaning: '仍然有人记得' },
      ],
    };
  }

  if (task === 'voice_cards') {
    const b = ctx.project?.bible || {};
    const people = [b.protagonist, ...(b.cast || [])].filter((p) => p?.name);
    return {
      characters: people.map((p, i) => ({
        name: p.name,
        voiceCard: p.voiceCard || {
          rhythm: i === 0 ? '短句，常停顿' : '中长句，层层递进',
          lexicon: i === 0 ? '日常词，少术语' : '书面语，爱讲道理',
          address: i === 0 ? '直呼其名' : '称对方"你"',
          tics: [i === 0 ? '按规矩来' : '规矩就是规矩'],
          taboo: i === 0 ? '不提自己的账' : '不谈自己破过例',
          subtext: i === 0 ? '越在意越谈钱' : '用道理压人',
          sample: i === 0 ? '按规矩来，你确定？' : '规矩就是规矩，我是在帮你。',
        },
      })),
    };
  }

  if (task === 'voice_samples') {
    const b = ctx.project?.bible || {};
    const people = [b.protagonist, ...(b.cast || [])].filter((p) => p?.name);
    const lines = [];
    for (const p of people) {
      const vc = p.voiceCard || {};
      const tic = (vc.tics || [])[0] || '按规矩来';
      lines.push({ speaker: p.name, text: `${tic}，这件事没有你想的那么简单。` });
      const sample = vc.sample ? String(vc.sample).replace(/[。！？!?]$/, '') : tic;
      lines.push({ speaker: p.name, text: `${sample}，你打算怎么办？` });
    }
    return { lines };
  }

  if (task === 'voice_guess') {
    const b = ctx.project?.bible || {};
    const people = [b.protagonist, ...(b.cast || [])].filter((p) => p?.name);
    const lines = ctx.extra?.lines || [];
    return {
      guesses: lines.map((l, i) => {
        const text = String(l.text || '');
        const hit = people.find((p) => {
          const vc = p.voiceCard || {};
          return (vc.tics || []).some((t) => t && text.includes(t))
            || (vc.sample && text.includes(String(vc.sample).slice(0, 8)));
        }) || people[i % people.length] || {};
        return { index: i + 1, name: hit.name || '', confidence: 4, reason: '命中声线卡里的口癖或示例句' };
      }),
    };
  }

  if (task === 'ab_compare') {
    return {
      A: { theme: 4, voice: 4, readability: 4 },
      B: { theme: 3.5, voice: 4, readability: 4.5 },
      winner: 'A',
      reason: 'A 的主题选择更具体，代价落到了人物关系上；B 节奏更顺，但主题推进偏解释。',
    };
  }

  return { ok: true };
}

/** 逐字流式输出，模拟真实打点节奏 */
export async function* streamText(text, { delay = 10, chunk = 3, signal } = {}) {
  for (let i = 0; i < text.length; i += chunk) {
    if (signal?.aborted) throw new Error('aborted');
    yield text.slice(i, i + chunk);
    if (delay > 0) await new Promise((r) => setTimeout(r, delay));
  }
}

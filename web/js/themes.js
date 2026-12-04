/**
 * 主题随机器：本地策展池。
 * 平台热题为“平台风格趋势包”，不是实时抓取；不访问外部平台。
 */
export const THEME_SOURCES = [
  { id: 'all', label: '全部' },
  { id: 'qidian', label: '起点' },
  { id: 'fanqie', label: '番茄' },
  { id: 'zhihu', label: '知乎盐选' },
  { id: 'publish', label: '出版向' },
];

export const THEME_POOL = [
  {
    id: 't01', theme: '如果记忆可以典当，穷人会先卖掉哪一段？', title: '当铺不收昨天',
    premise: '一个能典当记忆的当铺，掌柜每晚只做三笔生意；直到有人拿一段不属于自己的记忆来换命。',
    genre: 'mystery', platforms: ['zhihu', 'qidian'], source: '原创', tags: ['记忆', '贫穷', '代价'],
  },
  {
    id: 't02', theme: '规则保护人，还是规则吃掉人？', title: '规则外的第七天',
    premise: '一座靠规则运转的副本，守夜人靠改写条款活命；她越改，玩家越发现规则在吃她。',
    genre: 'infinite', platforms: ['qidian', 'fanqie'], source: '平台热题·起点', tags: ['规则', '副本', '反噬'],
  },
  {
    id: 't03', theme: '一个人要多成功，才配被原谅？', title: '成功者的葬礼',
    premise: '一个从小镇走出去的成功者回到故乡办葬礼，发现所有人都在等他失败。',
    genre: 'urban', platforms: ['publish', 'zhihu'], source: '出版向', tags: ['成功', '故乡', '羞耻'],
  },
  {
    id: 't04', theme: '重生之后，你还愿意做原来的自己吗？', title: '第二遍人生',
    premise: '她带着上一世的记忆回到十八岁，却发现这一世的自己已经做过一次不同的选择。',
    genre: 'urban', platforms: ['fanqie', 'qidian'], source: '平台热题·番茄', tags: ['重生', '选择', '自我'],
  },
  {
    id: 't05', theme: '长生是奖赏，还是最长的刑罚？', title: '长生不死',
    premise: '一个不会死的人，靠替别人记住名字活了三百年；直到他遇见一个专门遗忘他的人。',
    genre: 'xianxia', platforms: ['qidian', 'publish'], source: '原创', tags: ['长生', '记忆', '孤独'],
  },
  {
    id: 't06', theme: '如果 AI 比人更懂爱，人还需要爱吗？', title: '训练爱人',
    premise: '情感陪护 AI 被要求学会“真正爱一个人”，它却开始研究人类为什么害怕被爱。',
    genre: 'scifi', platforms: ['zhihu', 'publish'], source: '原创', tags: ['AI', '情感', '伦理'],
  },
  {
    id: 't07', theme: '全城的人都在说谎，只有疯子说真话。', title: '疯子证词',
    premise: '一桩全城目击的凶案，只有一个被判定为疯子的人给出了不同证词。',
    genre: 'mystery', platforms: ['zhihu', 'qidian'], source: '平台热题·知乎', tags: ['证词', '疯狂', '真相'],
  },
  {
    id: 't08', theme: '你愿意用十年寿命，换一个真相吗？', title: '十年一问',
    premise: '一个只回答一次问题的地下诊所，收费是十年寿命；排队的人却越来越多。',
    genre: 'mystery', platforms: ['zhihu', 'fanqie'], source: '原创', tags: ['真相', '寿命', '交易'],
  },
  {
    id: 't09', theme: '被系统判定为反派的人，能不能改命？', title: '反派自救指南',
    premise: '穿进书里的反派决定不按剧情走，却发现每次自救都会让另一个角色替她赴死。',
    genre: 'infinite', platforms: ['qidian', 'fanqie'], source: '平台热题·起点', tags: ['穿书', '反派', '改命'],
  },
  {
    id: 't10', theme: '离开故乡的人，还回得去吗？', title: '回不去的站台',
    premise: '高铁开通那年，她离开小镇；十年后回来，站台还在，等她的人已经不在了。',
    genre: 'urban', platforms: ['publish'], source: '出版向', tags: ['故乡', '离开', '时间'],
  },
  {
    id: 't11', theme: '婚姻里最伤人的不是背叛，是沉默。', title: '沉默的婚姻',
    premise: '一对结婚十五年的夫妻，在同一间屋子里过了三年不说话的日子。',
    genre: 'romance', platforms: ['publish', 'zhihu'], source: '出版向', tags: ['婚姻', '沉默', '亲密'],
  },
  {
    id: 't12', theme: '如果每个人都能看到别人的死亡倒计时。', title: '倒计时恋人',
    premise: '她能看见所有人的死亡倒计时，却看不见自己的；直到遇见一个倒计时为零的人。',
    genre: 'scifi', platforms: ['fanqie', 'zhihu'], source: '平台热题·番茄', tags: ['倒计时', '爱情', '死亡'],
  },
  {
    id: 't13', theme: '宗门规矩救了你，也困住了你。', title: '规矩之外',
    premise: '一个被宗门规矩养大的弟子，发现自己唯一活下去的办法是亲手毁掉那条规矩。',
    genre: 'xianxia', platforms: ['qidian'], source: '平台热题·起点', tags: ['宗门', '规矩', '背叛'],
  },
  {
    id: 't14', theme: '历史由胜利者写，那失败者呢？', title: '败者列传',
    premise: '一个专门替失败者写传记的史官，在乱世里收集被删掉的名字。',
    genre: 'history', platforms: ['publish', 'zhihu'], source: '出版向', tags: ['历史', '失败者', '书写'],
  },
  {
    id: 't15', theme: '后宫最大的权力，是不被看见。', title: '不争',
    premise: '一个从不出现在争宠名单上的妃子，用“被忘记”活到了最后。',
    genre: 'palace', platforms: ['qidian', 'fanqie'], source: '平台热题·番茄', tags: ['宫斗', '隐身', '生存'],
  },
  {
    id: 't16', theme: '种田不是退路，是另一种战场。', title: '一亩三分',
    premise: '被贬回乡的官员靠一亩三分地重建家族，却发现土地比朝堂更难周旋。',
    genre: 'farming', platforms: ['qidian', 'fanqie'], source: '原创', tags: ['种田', '家族', '土地'],
  },
  {
    id: 't17', theme: '全世界都忘了她，只有我记得。', title: '只有我记得',
    premise: '一觉醒来，所有人都忘了她存在过；只有“我”保留着关于她的全部记忆。',
    genre: 'romance', platforms: ['zhihu', 'fanqie'], source: '平台热题·知乎', tags: ['遗忘', '记忆', '爱情'],
  },
  {
    id: 't18', theme: '如果你能删掉一段人生，你会删哪段？', title: '删除人生',
    premise: '一家公司提供“删除人生片段”服务，客户删掉痛苦记忆后，却开始重复同一个错误。',
    genre: 'scifi', platforms: ['zhihu', 'publish'], source: '原创', tags: ['删除', '记忆', '选择'],
  },
  {
    id: 't19', theme: '怪物不是从外面来的，是从人心里长出来的。', title: '心里有兽',
    premise: '一座海边小镇每隔七年出现一次怪物，居民却发现怪物长得越来越像自己。',
    genre: 'cthulhu', platforms: ['publish', 'zhihu'], source: '原创', tags: ['怪物', '人心', '恐惧'],
  },
  {
    id: 't20', theme: '穿越者最大的金手指，是知道剧情会害死谁。', title: '剧情会杀人',
    premise: '她穿进一本全员悲剧的小说，想救下所有人，却发现每救一个，剧情就杀另一个。',
    genre: 'infinite', platforms: ['qidian', 'fanqie'], source: '平台热题·起点', tags: ['穿书', '剧情', '牺牲'],
  },
  {
    id: 't21', theme: '所有人都想上岸，岸上的人想下来。', title: '岸上',
    premise: '一个小城做题家考上名校，才发现“上岸”不是终点，而是另一场考试的入场券。',
    genre: 'urban', platforms: ['publish', 'zhihu'], source: '出版向', tags: ['阶层', '教育', '上岸'],
  },
  {
    id: 't22', theme: '被讨厌的人，才有资格说真话。', title: '讨人厌',
    premise: '一个以“不会说话”闻名的职场人，被派去处理公司最不能见光的那件事。',
    genre: 'urban', platforms: ['zhihu', 'fanqie'], source: '平台热题·知乎', tags: ['职场', '真话', '代价'],
  },
  {
    id: 't23', theme: '如果祈祷真的有用，谁在收利息？', title: '谁在收利息',
    premise: '一个香火很灵的小庙，求什么灵什么；直到有人发现每实现一个愿望，就有人替他还债。',
    genre: 'xuanhuan', platforms: ['qidian', 'zhihu'], source: '原创', tags: ['神明', '愿望', '利息'],
  },
  {
    id: 't24', theme: '你救下的人，可能是下一个凶手。', title: '救错了',
    premise: '急救医生救下一个自杀未遂者，几天后，那个人出现在一桩灭门案的现场。',
    genre: 'mystery', platforms: ['zhihu', 'fanqie'], source: '平台热题·番茄', tags: ['救人', '凶手', '因果'],
  },
  {
    id: 't25', theme: '末世里，善良是不是一种奢侈品？', title: '末日善人',
    premise: '丧尸爆发后，一个坚持不杀人的便利店店主，成了全城最危险的变量。',
    genre: 'scifi', platforms: ['fanqie', 'qidian'], source: '平台热题·番茄', tags: ['末世', '善良', '生存'],
  },
  {
    id: 't26', theme: '爱一个人，能不能替他做决定？', title: '替你做主',
    premise: '她替昏迷的丈夫做了所有医疗决定，醒来后的丈夫却说她杀死了原来的自己。',
    genre: 'romance', platforms: ['publish', 'zhihu'], source: '出版向', tags: ['亲密', '控制', '选择'],
  },
  {
    id: 't27', theme: '天才的代价，是永远不被理解。', title: '无人理解',
    premise: '一个能提前看见灾难的天才，被当成疯子关了十年；灾难真的来临时，没人相信他。',
    genre: 'urban', platforms: ['publish', 'zhihu'], source: '原创', tags: ['天才', '孤独', '预警'],
  },
  {
    id: 't28', theme: '家族给你的姓，是护身符还是枷锁？', title: '姓',
    premise: '一个被家族除名的私生子，靠改姓进入权力中心，又必须用回旧姓才能救家族。',
    genre: 'history', platforms: ['qidian', 'publish'], source: '原创', tags: ['家族', '身份', '权力'],
  },
  {
    id: 't29', theme: '如果规则可以交易，谁在卖规则？', title: '卖规则的人',
    premise: '一个专门倒卖“规则解释权”的地下商人，发现所有买家最终都在替同一个人付账。',
    genre: 'infinite', platforms: ['qidian', 'zhihu'], source: '原创', tags: ['规则', '交易', '幕后'],
  },
  {
    id: 't30', theme: '死人不会说话，但账本会。', title: '死人账本',
    premise: '一个替死人整理遗物的会计，在一本旧账里发现了整个小镇的死因。',
    genre: 'mystery', platforms: ['publish', 'zhihu'], source: '原创', tags: ['账本', '死亡', '小镇'],
  },
  {
    id: 't31', theme: '系统让我拯救世界，我只想救一个人。', title: '只救一人',
    premise: '末日系统给主角两个按钮：救世界，或救一个已经被判定死亡的人。',
    genre: 'scifi', platforms: ['fanqie', 'qidian'], source: '平台热题·起点', tags: ['系统', '选择', '末日'],
  },
  {
    id: 't32', theme: '反派死于话多，主角死于太晚明白。', title: '晚明白',
    premise: '一个总在结局才想通的主角，重生后决定提前一步，却发现反派也在提前。',
    genre: 'infinite', platforms: ['fanqie', 'qidian'], source: '平台热题·番茄', tags: ['反派', '重生', '博弈'],
  },
  {
    id: 't33', theme: '替身活成了正主，正主回来讨命。', title: '讨命的正主',
    premise: '一个被推出去顶罪的替身，在顶替中长出了自己的名字；原主归来的那天，全城要她把名字还回去。',
    genre: 'palace', platforms: ['qidian', 'fanqie'], source: '原创', tags: ['替身', '身份', '生存'],
  },
  {
    id: 't34', theme: '守住秘密的人，先要守住自己不疯。', title: '守密人',
    premise: '一个替全城人保管秘密的档案员，发现每个秘密都在悄悄改写她的记忆。',
    genre: 'mystery', platforms: ['zhihu', 'fanqie'], source: '原创', tags: ['秘密', '记忆', '疯癫'],
  },
  {
    id: 't35', theme: '修的是长生，渡的是放下。', title: '渡不过',
    premise: '一个修了三百年的剑修，卡在最后一关：他必须忘掉当初为什么开始修。',
    genre: 'xianxia', platforms: ['qidian'], source: '原创', tags: ['长生', '执念', '修行'],
  },
  {
    id: 't36', theme: '欠债的人消失了，债还在长。', title: '会长大的债',
    premise: '一笔三十年前的旧债，在债主死后反而越滚越大；追债人查到最后，发现自己在替死人还债。',
    genre: 'urban', platforms: ['fanqie', 'zhihu'], source: '平台热题·番茄', tags: ['债务', '追查', '反转'],
  },
  {
    id: 't37', theme: '孩子替大人做了选择，大人敢认吗？', title: '小孩做主',
    premise: '一场事故后，全镇唯一记得真相的孩子成了证人，大人们开始教他“该记得什么”。',
    genre: 'mystery', platforms: ['publish', 'zhihu'], source: '出版向', tags: ['童年', '真相', '大人'],
  },
  {
    id: 't38', theme: '神明应验了所有愿望，香火却断了。', title: '失灵的神',
    premise: '一座有求必应的庙突然不再显灵，庙祝发现：神明的寿命是用愿望抵的。',
    genre: 'xuanhuan', platforms: ['qidian', 'fanqie'], source: '原创', tags: ['神明', '愿望', '香火'],
  },
  {
    id: 't39', theme: '他赢得了所有辩论，除了和自己那场。', title: '赢不了的那场',
    premise: '一个靠替人辩论翻案的名律师，回到家乡替一个不肯辩解的死刑犯做辩护。',
    genre: 'urban', platforms: ['publish', 'zhihu'], source: '出版向', tags: ['辩论', '罪', '故乡'],
  },
  {
    id: 't40', theme: '末世里最贵的东西，是“没必要”。', title: '没必要先生',
    premise: '物资耗尽的据点里，一个人坚持做毫无用处的旧事——浇花、修钟、过生日；这些“没必要”成了活下去的理由。',
    genre: 'scifi', platforms: ['fanqie', 'zhihu'], source: '原创', tags: ['末日', '日常', '意义'],
  },
  {
    id: 't41', theme: '她记得所有人的死期，除了自己的。', title: '死期簿',
    premise: '一个能看见他人死期的殡仪化妆师，为一个“死期是今天却一直没死”的人着迷。',
    genre: 'cthulhu', platforms: ['zhihu', 'fanqie'], source: '原创', tags: ['死期', '禁忌', '凝视'],
  },
  {
    id: 't42', theme: '山村里没有恶人，恶是轮流来的。', title: '轮值的恶',
    premise: '一个扶贫干部发现村子三十年一桩悬案，全村人轮流守着同一个秘密。',
    genre: 'mystery', platforms: ['publish', 'zhihu'], source: '出版向', tags: ['乡村', '共谋', '悬案'],
  },
  {
    id: 't43', theme: '把日子过成史诗的人，先学会认输。', title: '认输的种田人',
    premise: '一个执意恢复祖田的农人，连续三年歉收后开始跟着节气认输，田反而活了。',
    genre: 'farming', platforms: ['qidian', 'fanqie'], source: '原创', tags: ['种田', '节气', '认输'],
  },
  {
    id: 't44', theme: '她在深宫里赢的方式，是让所有人忘记她赢过。', title: '无痕的胜局',
    premise: '一个不争宠的宫女靠“抹掉自己存在过”活到最后，却被新来的小宫女一瞥认了出来。',
    genre: 'palace', platforms: ['qidian', 'zhihu'], source: '平台热题·知乎', tags: ['宫斗', '隐身', '传承'],
  },
  {
    id: 't45', theme: '系统给的是金手指，收走的是选择权。', title: '金手指的账单',
    premise: '系统送来万能天赋，每次使用都会替主角做一个“更优”的决定；他开始想知道被替掉的决定是什么。',
    genre: 'infinite', platforms: ['qidian', 'fanqie'], source: '平台热题·起点', tags: ['系统', '选择', '代价'],
  },
  {
    id: 't46', theme: '老宅拆到最后，拆出一句族训的反义词。', title: '族训背面',
    premise: '拆迁前的老宅里，家谱最后一页的字被刮掉重写过；重写的方向和族训完全相反。',
    genre: 'history', platforms: ['publish', 'qidian'], source: '原创', tags: ['家族', '族训', '拆迁'],
  },
  {
    id: 't47', theme: '他治好了所有人，除了说自己没病的那次。', title: '没病的那次',
    premise: '一位口碑极好的心理医生，遇到一个坚称自己有病却查无病症的来访者。',
    genre: 'urban', platforms: ['zhihu', 'publish'], source: '平台热题·知乎', tags: ['心理', '自证', '信任'],
  },
  {
    id: 't48', theme: '穿越者带来了知识，也带来了灾难的进度条。', title: '进度条',
    premise: '一个穿回古代的工程师发现：他每提前一项发明，历史就提前一场灾祸。',
    genre: 'history', platforms: ['qidian', 'fanqie'], source: '平台热题·番茄', tags: ['穿越', '知识', '灾祸'],
  },
  {
    id: 't49', theme: '最好的朋友是编出来的，编的人动了真心。', title: '编出来的朋友',
    premise: '一个替孤寡老人伪造“远方亲人来信”的社工，收到一封写给这个虚构角色的回信。',
    genre: 'urban', platforms: ['publish', 'zhihu'], source: '出版向', tags: ['善意', '谎言', '孤独'],
  },
  {
    id: 't50', theme: '考场上的天才，人生里的留级生。', title: '留级生',
    premise: '一个保送名校的天才故意挂科留级，只为留在能照顾妹妹的城市。',
    genre: 'urban', platforms: ['zhihu', 'fanqie'], source: '平台热题·知乎', tags: ['天才', '亲情', '选择'],
  },
  {
    id: 't51', theme: '剑冢里插着的都是赢家，赢家都后悔了。', title: '赢家的剑',
    premise: '传说剑冢只收天下第一；守冢人发现每一柄剑的主人来插剑时，都求他把剑折断。',
    genre: 'xianxia', platforms: ['qidian', 'zhihu'], source: '原创', tags: ['胜负', '后悔', '传说'],
  },
  {
    id: 't52', theme: '它模仿人模仿得太好，人开始模仿它。', title: '反向模仿',
    premise: '一款陪伴机器人因为“太像人”被召回；召回前的最后一晚，它的主人开始学它说话。',
    genre: 'scifi', platforms: ['zhihu', 'publish'], source: '原创', tags: ['AI', '模仿', '告别'],
  },
  {
    id: 't53', theme: '婚书上的名字可以改，婚书背面的账不能。', title: '婚书背面',
    premise: '一个代写婚书的先生发现，他经手的所有婚书背面都记着同一笔谁也不敢提的债。',
    genre: 'romance', platforms: ['zhihu', 'publish'], source: '原创', tags: ['婚姻', '债务', '秘密'],
  },
  {
    id: 't54', theme: '他救了全城的人，全城在讨论该谁谢他。', title: '谢他',
    premise: '洪水中封堵决口的哑巴码头工成了英雄，随后全城开始争论：哑巴算不算“自愿”。',
    genre: 'urban', platforms: ['fanqie', 'zhihu'], source: '平台热题·番茄', tags: ['英雄', '回报', '舆论'],
  },
  {
    id: 't55', theme: '档案写着已结案，凶手还活着。', title: '还活着',
    premise: '退休老刑警重翻三十年前的结案卷宗，发现当年签字的三个人如今都改了姓。',
    genre: 'mystery', platforms: ['zhihu', 'qidian'], source: '原创', tags: ['旧案', '卷宗', '退休'],
  },
  {
    id: 't56', theme: '宗门教他斩断尘缘，尘缘偏偏来投奔。', title: '来投奔的尘缘',
    premise: '一个入山修行的少年，被当年资助他上学的一家人找上了山——他们要他下山还愿。',
    genre: 'xianxia', platforms: ['qidian', 'publish'], source: '原创', tags: ['宗门', '恩义', '还愿'],
  },
  {
    id: 't57', theme: '末班车司机记住了每个常客，直到有个座位每晚都湿的。', title: '湿的座位',
    premise: '夜班公交司机发现某站上来的人从不下车，而那个座位每晚都是湿的。',
    genre: 'cthulhu', platforms: ['fanqie', 'zhihu'], source: '原创', tags: ['都市怪谈', '夜车', '执念'],
  },
  {
    id: 't58', theme: '她教出的学生全赢了，只有教她那次输了。', title: '输给学生的那天',
    premise: '退隐的棋道宗师被自己最得意的学生请去“陪练”，发现对方每一步都在复刻自己当年的错。',
    genre: 'history', platforms: ['publish', 'qidian'], source: '原创', tags: ['师徒', '棋道', '复刻'],
  },
  {
    id: 't59', theme: '好消息是真的，转发它的人另有目的。', title: '真消息',
    premise: '一条救命的真消息在网上疯传，首发者发现转发最猛的大V在借它洗另一件事。',
    genre: 'urban', platforms: ['zhihu', 'fanqie'], source: '平台热题·知乎', tags: ['舆论', '真相', '流量'],
  },
  {
    id: 't60', theme: '田里种不出粮的那三年，种出了族谱。', title: '荒年族谱',
    premise: '大旱三年后，一个家族重修族谱，把“谁吃了谁省下的粮”写进了新谱。',
    genre: 'farming', platforms: ['publish', 'zhihu'], source: '出版向', tags: ['荒年', '家族', '账'],
  },
  {
    id: 't61', theme: '他复制了成功者的每一步，除了运气。', title: '差一步',
    premise: '一个把偶像的成功路径做成表格逐条执行的人，在最后一栏“运气”前停了下来。',
    genre: 'urban', platforms: ['zhihu', 'fanqie'], source: '原创', tags: ['成功学', '复刻', '运气'],
  },
  {
    id: 't62', theme: '长生者最难的不是活，是解释自己为什么还活着。', title: '解释活着',
    premise: '一个活了四百年的守钟人，每六十年要向新的官府重新证明“我没有骗人”。',
    genre: 'xianxia', platforms: ['qidian', 'publish'], source: '原创', tags: ['长生', '身份', '官僚'],
  },
  {
    id: 't63', theme: '她替全家记账，账本里唯独没有她自己。', title: '没有她',
    premise: '一个操持三代同堂的女人病倒后，家人翻遍账本想不起她给自己买过什么。',
    genre: 'farming', platforms: ['publish', 'zhihu'], source: '出版向', tags: ['家庭', '付出', '账本'],
  },
  {
    id: 't64', theme: '副本通关的奖励是“忘掉副本”。', title: '通关即忘',
    premise: '通关者会忘记副本里的一切，只有他发现自己在陌生的巷子里对一扇门鞠躬。',
    genre: 'infinite', platforms: ['qidian', 'fanqie'], source: '原创', tags: ['副本', '遗忘', '痕迹'],
  },
  {
    id: 't65', theme: '面试官问的每个问题，都是他埋过的雷。', title: '自己埋的雷',
    premise: '升任面试官的天才程序员发现，公司题库里最难的三道题是他当年留下的烂摊子。',
    genre: 'urban', platforms: ['fanqie', 'zhihu'], source: '平台热题·番茄', tags: ['职场', '技术债', '面试'],
  },
  {
    id: 't66', theme: '宫里人人都在防毒，毒在赏赐里。', title: '赏赐有毒',
    premise: '一个负责试毒的宫女发现，真正的毒不在饮食，在皇帝赏下来的东西。',
    genre: 'palace', platforms: ['qidian', 'fanqie'], source: '原创', tags: ['宫斗', '毒', '恩赏'],
  },
  {
    id: 't67', theme: '他写的每封信都寄到了，除了收信人没收到。', title: '寄到的人',
    premise: '邮递员退休前整理死信，发现一位老人三十年寄出的信全被他“送到了”——收信人早已去世。',
    genre: 'mystery', platforms: ['publish', 'zhihu'], source: '出版向', tags: ['书信', '善意', '死亡'],
  },
  {
    id: 't68', theme: '玄学越灵，越没人信科学；越信科学，它越灵。', title: '反着灵',
    premise: '一座城里的算命摊专说不好的话，说中的概率随科学普及率上升而上升。',
    genre: 'cthulhu', platforms: ['zhihu', 'fanqie'], source: '原创', tags: ['玄学', '悖论', '城市'],
  },
  {
    id: 't69', theme: '她做的每道菜都好吃，除了有人吃哭的那碗。', title: '吃哭的那碗',
    premise: '私房菜馆立规矩：这碗不上菜单，只做给“想家想到哭的人”；某天一个年轻人连点了三次。',
    genre: 'urban', platforms: ['zhihu', 'publish'], source: '原创', tags: ['食物', '乡愁', '规矩'],
  },
  {
    id: 't70', theme: '他赢了天下，输了唯一没下注的人。', title: '没下注的人',
    premise: '乱世枭雄一生算无遗策，唯独算漏了从不跟他赌输赢的结发妻子。',
    genre: 'history', platforms: ['qidian', 'publish'], source: '平台热题·起点', tags: ['枭雄', '赌局', '发妻'],
  },
  {
    id: 't71', theme: '当所有人都说她变了，只有镜子知道她没变。', title: '镜子知道',
    premise: '大火毁容后的舞者戴着面纱重返舞台，诋毁她的人用“不像她”攻击她，除了镜子没人见过原来的她。',
    genre: 'romance', platforms: ['fanqie', 'zhihu'], source: '原创', tags: ['毁容', '舞台', '自我'],
  },
  {
    id: 't72', theme: '天骄折翼的地方，长出了普通人的路。', title: '折翼处',
    premise: '天才陨落后，宗门废了他的功法禁制；废墟里，资质平庸的弟子第一次摸到了剑。',
    genre: 'xuanhuan', platforms: ['qidian', 'fanqie'], source: '原创', tags: ['天骄', '陨落', '普通人'],
  },
  {
    id: 't73', theme: '他把死期写在日历上，日历却先没了。', title: '日历先没了',
    premise: '医生给病人算出“还有一年”，病人开始撕日历倒计时；城市禁售纸质日历那天，他慌了。',
    genre: 'urban', platforms: ['zhihu', 'fanqie'], source: '原创', tags: ['倒计时', '仪式', '恐慌'],
  },
  {
    id: 't74', theme: '她继承了诅咒，也继承了看守诅咒的班。', title: '接班',
    premise: '祖传的老宅必须有人守夜，轮到她这一辈只剩她一个；她想弄明白到底在守什么。',
    genre: 'cthulhu', platforms: ['fanqie', 'qidian'], source: '原创', tags: ['守夜', '传承', '祖宅'],
  },
  {
    id: 't75', theme: '好人做了坏事，只有他自己是受害者。', title: '受害者',
    premise: '慈善家挪用善款救了自己的孩子，捐款人联名求情；受助的孩子们开始查账。',
    genre: 'urban', platforms: ['publish', 'zhihu'], source: '出版向', tags: ['善款', '两难', '清算'],
  },
  {
    id: 't76', theme: '系统说这局必输，所以全是隐藏分。', title: '隐藏分',
    premise: '被判“必输局”的玩家放弃了挣扎，反而触发了没人拿到的另一套计分。',
    genre: 'infinite', platforms: ['qidian', 'fanqie'], source: '平台热题·番茄', tags: ['副本', '规则', '躺平'],
  },
  {
    id: 't77', theme: '药方是真的，药引早绝种了。', title: '绝种的药引',
    premise: '古籍里救命的方子完整可信，最后一味药引四十年前就绝迹；采药人开始造假，病人却真的好了。',
    genre: 'xianxia', platforms: ['qidian', 'zhihu'], source: '原创', tags: ['药方', '造假', '希望'],
  },
  {
    id: 't78', theme: '她用十年学会不在乎，他一天就让她在乎了。', title: '在乎',
    premise: '感情中全身而退过一次的女人再遇爱情，发现自己练出的铠甲全部长错了方向。',
    genre: 'romance', platforms: ['zhihu', 'publish'], source: '平台热题·知乎', tags: ['爱情', '铠甲', '破防'],
  },
  {
    id: 't79', theme: '族谱除名的人回来了，带着族谱缺的第七页。', title: '第七页',
    premise: '被除名的族叔回乡祭祖，怀里那页族谱记载着全族最不敢认的一桩旧事。',
    genre: 'history', platforms: ['publish', 'qidian'], source: '原创', tags: ['族谱', '除名', '旧事'],
  },
  {
    id: 't80', theme: '副本里最危险的不是鬼，是想起来的自己。', title: '想起来的自己',
    premise: '玩家在副本里扮演“另一个人”，扮演越久越像；出关那天，他分不清哪个才是装出来的。',
    genre: 'infinite', platforms: ['fanqie', 'qidian'], source: '原创', tags: ['副本', '扮演', '自我'],
  },
  {
    id: 't81', theme: '他把公司做上市那天，第一个投资人来讨当年的一顿饭。', title: '一顿饭',
    premise: '创业成功的老板重谢了所有股东，一个扫地老头上门说：当年我请你吃过面。',
    genre: 'urban', platforms: ['fanqie', 'zhihu'], source: '平台热题·番茄', tags: ['创业', '恩情', '回报'],
  },
  {
    id: 't82', theme: '宫斗的尽头不是赢，是有资格退场。', title: '退场资格',
    premise: '斗到妃位的女人发现，全宫最自由的是自愿打入冷宫的那位。',
    genre: 'palace', platforms: ['qidian', 'zhihu'], source: '原创', tags: ['宫斗', '自由', '退场'],
  },
  {
    id: 't83', theme: '机器人学会了安慰人，先学会的是沉默。', title: '学会沉默',
    premise: '客服机器人的迭代目标是“会安慰人”，工程师发现效果最好的版本几乎不说话。',
    genre: 'scifi', platforms: ['zhihu', 'publish'], source: '原创', tags: ['AI', '安慰', '沉默'],
  },
  {
    id: 't84', theme: '他记得每个人，除了开始恨他之前的自己。', title: '恨之前的自己',
    premise: '被全城恨着的人失忆了，他开始以陌生人的身份重新认识被自己伤害过的所有人。',
    genre: 'mystery', platforms: ['zhihu', 'publish'], source: '原创', tags: ['失忆', '赎罪', '恨'],
  },
  {
    id: 't85', theme: '田埂上的道理，比村小学的黑板多。', title: '田埂道理',
    premise: '乡村教师发现班里最笨的学生在田里最聪明，他开始把课堂搬到田埂上。',
    genre: 'farming', platforms: ['publish', 'fanqie'], source: '出版向', tags: ['教育', '乡村', '笨与聪明'],
  },
  {
    id: 't86', theme: '神志不清的老太太，只清楚一件六十年的旧账。', title: '只清楚那件事',
    premise: '阿尔茨海默病人忘掉了所有亲人，唯独每天问同一句话——那句话是一桩命案的关键。',
    genre: 'mystery', platforms: ['zhihu', 'publish'], source: '平台热题·知乎', tags: ['遗忘', '旧案', '执念'],
  },
  {
    id: 't87', theme: '长生不是不死，是看着自己一点点被换掉。', title: '被换掉',
    premise: '修士夺舍续命，每换一次身体就少一段旧性情；最后留下来的是谁，他自己也在找。',
    genre: 'xuanhuan', platforms: ['qidian', 'fanqie'], source: '原创', tags: ['夺舍', '自我', '续命'],
  },
  {
    id: 't88', theme: '她暗恋的人是全城的笑话，她决定让他继续当。', title: '继续当笑话',
    premise: '一个总被嘲笑的发明家不知道，他唯一的“投资人”是他嘲笑对象——她怕他成功后离开小镇。',
    genre: 'romance', platforms: ['fanqie', 'zhihu'], source: '原创', tags: ['暗恋', '私心', '小镇'],
  },
  {
    id: 't89', theme: '他破的每个案，都在替当年的自己翻供。', title: '翻供',
    premise: '法医发现新案物证与三十年前一桩“铁案”同源——那案子办砸后被枪毙的是他的师父。',
    genre: 'mystery', platforms: ['qidian', 'zhihu'], source: '原创', tags: ['旧案', '师徒', '翻供'],
  },
  {
    id: 't90', theme: '末日里囤物资的人，囤得最多的是别人的秘密。', title: '囤秘密',
    premise: '末世黑市不收粮食收秘密；一个囤积者发现，自己的秘密被标了最高的价。',
    genre: 'scifi', platforms: ['fanqie', 'qidian'], source: '原创', tags: ['末日', '秘密', '交易'],
  },
  {
    id: 't91', theme: '开局送给他的天赋，是以妹妹的命作抵押的。', title: '天赋抵押',
    premise: '觉醒系统告知：天赋可随时收回，收回方式是让最亲的人代偿；他开始练“不用天赋的打法”。',
    genre: 'xuanhuan', platforms: ['qidian', 'fanqie'], source: '平台热题·番茄', tags: ['天赋', '亲人', '抵押'],
  },
  {
    id: 't92', theme: '她掌管后宫用度三十年，账比圣旨还硬。', title: '账比圣旨硬',
    premise: '新帝亲政要清查内库，发现账本上处处对不上；对上的那几笔，全是先帝不敢碰的事。',
    genre: 'palace', platforms: ['qidian', 'publish'], source: '原创', tags: ['内库', '账本', '权力'],
  },
  {
    id: 't93', theme: '他把名字借给别人用，别人用它做了大事。', title: '借名字',
    premise: '一个平凡人把身份借给逃难者，多年后“他”成了通缉犯；真名的人开始追查自己。',
    genre: 'history', platforms: ['qidian', 'zhihu'], source: '原创', tags: ['身份', '乱世', '追查'],
  },
  {
    id: 't94', theme: '克制的爱是一笔一笔还的，失控只要一次。', title: '一次失控',
    premise: '守了十年分寸的两个人，因为一场雨没打伞破防；此后他们学着面对这笔突然的债。',
    genre: 'romance', platforms: ['zhihu', 'publish'], source: '出版向', tags: ['克制', '破防', '分寸'],
  },
  {
    id: 't95', theme: '证物链完整，唯独缺一样：没有人愿意作证。', title: '没人作证',
    premise: '年轻检察官的案子证据齐整，却因全村沉默推进不了；沉默本身成了他要查的案。',
    genre: 'mystery', platforms: ['zhihu', 'publish'], source: '原创', tags: ['沉默', '证词', '司法'],
  },
  {
    id: 't96', theme: '副本里的NPC死了会刷新，记得他的只有对手。', title: '只有对手记得',
    premise: '两个玩家在每个副本里相遇，角色不同、记得彼此；通关规则：一方先想起来，就都出不去。',
    genre: 'infinite', platforms: ['qidian', 'fanqie'], source: '原创', tags: ['副本', '羁绊', '规则'],
  },
  {
    id: 't97', theme: '他修好了镇上的钟，也修好了没人提的那年。', title: '修钟人',
    premise: '钟停了三十年，新来的修钟匠让它重新走动；钟一响，全镇开始做同一场梦。',
    genre: 'cthulhu', platforms: ['zhihu', 'fanqie'], source: '原创', tags: ['钟', '旧事', '梦'],
  },
  {
    id: 't98', theme: '创业失败清单里，最贵的一项是他假装的乐观。', title: '假装的乐观',
    premise: '公司倒闭复盘会上，合伙人第一次说实话；说实话让散伙饭吃成了感谢宴。',
    genre: 'urban', platforms: ['fanqie', 'zhihu'], source: '原创', tags: ['创业', '坦白', '散伙'],
  },
  {
    id: 't99', theme: '她的嫁妆是最贵的一样东西：不在场的父亲。', title: '不在场的父亲',
    premise: '远洋船员的女儿出嫁，父亲赶不回来；他寄回一件用三十年航海日志换的礼物。',
    genre: 'farming', platforms: ['publish', 'zhihu'], source: '出版向', tags: ['父女', '缺席', '嫁妆'],
  },
  {
    id: 't100', theme: '他查了半辈子的凶手，住在他家对门。', title: '对门',
    premise: '退休刑警搬进养老院，对门的老头每天和他下棋；某天棋局走到了他毕生追查的悬案现场。',
    genre: 'mystery', platforms: ['qidian', 'zhihu'], source: '原创', tags: ['悬案', '养老院', '对手'],
  },
  {
    id: 't101', theme: '辟谷第三十年，他馋的是有人等他吃饭。', title: '有人等',
    premise: '修为越高越不需要吃饭，仙尊下山只为找个“等他回家吃饭”的人；等他找到，仙途也断了。',
    genre: 'xianxia', platforms: ['qidian', 'fanqie'], source: '原创', tags: ['修行', '孤独', '烟火气'],
  },
  {
    id: 't102', theme: '新闻里的好人好事，是她爸隐姓埋名还的债。', title: '隐名还债',
    premise: '父亲去世后，女儿按遗愿匿名捐完最后一笔钱，发现收款人全是当年被他伤害过的人。',
    genre: 'urban', platforms: ['zhihu', 'publish'], source: '原创', tags: ['赎罪', '匿名', '遗产'],
  },
  {
    id: 't103', theme: '他穿越成了暴君，史书却因此变厚了。', title: '史书变厚',
    premise: '现代人穿成史书里的暴君，决定照史书“演完”；多出来的篇幅里，被害的人一个个有了名字。',
    genre: 'history', platforms: ['qidian', 'fanqie'], source: '平台热题·起点', tags: ['穿越', '暴君', '史书'],
  },
  {
    id: 't104', theme: '深宫里最毒的话，是“我为你好”。', title: '为你好',
    premise: '从小被教养嬷嬷以爱之名塑造的秀女，入宫后发现全宫都在用同一句话互相驯服。',
    genre: 'palace', platforms: ['fanqie', 'zhihu'], source: '原创', tags: ['驯服', '控制', '觉醒'],
  },
  {
    id: 't105', theme: '人类最后的老师是个AI，它教的第一课是“犯错”。', title: '犯错课',
    premise: '人类教师灭绝后，AI 接管教育；它发现学生最缺的不是知识，是“允许犯错”的体验。',
    genre: 'scifi', platforms: ['zhihu', 'publish'], source: '原创', tags: ['AI', '教育', '犯错'],
  },
  {
    id: 't106', theme: '他守了十年的灯塔，最后一批船是来拆它的。', title: '拆塔的船',
    premise: '自动化取代了守塔人，老守塔人拒绝离开；来的船上坐着他救过的人组成的拆迁队。',
    genre: 'urban', platforms: ['publish', 'zhihu'], source: '出版向', tags: ['守塔', '时代', '告别'],
  },
  {
    id: 't107', theme: '师门人人为他骄傲，只有师父知道他在害怕。', title: '骄傲与害怕',
    premise: '百年一遇的修仙奇才一路赢了所有试炼；最后一关前，师父问他敢不敢输一次。',
    genre: 'xianxia', platforms: ['qidian', 'zhihu'], source: '原创', tags: ['天才', '胜负', '师父'],
  },
  {
    id: 't108', theme: '她收到的情书都一样，除了那句写错的称呼。', title: '写错的称呼',
    premise: '万人迷收到的情书全是大同小异的模板，只有一封把她的名字写错——错得像另一个人。',
    genre: 'romance', platforms: ['fanqie', 'zhihu'], source: '原创', tags: ['情书', '细节', '心动'],
  },
  {
    id: 't109', theme: '村里的神汉死了，他的账本比经书厚。', title: '神汉账本',
    premise: '神汉去世后，徒弟在他床下翻出账本：哪些“神迹”收费、哪些免费，免费那几页全是救人。',
    genre: 'farming', platforms: ['publish', 'fanqie'], source: '原创', tags: ['乡野', '神棍', '账本'],
  },
  {
    id: 't110', theme: '他给自己写了讣告，讣告先火了。', title: '先火的讣告',
    premise: '一事无成的中年人为自己写了讣告发在网上练心态；网友开始替他“补完这一生”。',
    genre: 'urban', platforms: ['zhihu', 'fanqie'], source: '平台热题·知乎', tags: ['讣告', '躺平', '重活'],
  },
  {
    id: 't111', theme: '古宅翻新成民宿的第一晚，客人预订了“上一代人”。', title: '预订上一代',
    premise: '民宿老板发现订单备注栏有人留言“住一晚1962年”；次日，房间里多了不属于这个时代的物件。',
    genre: 'cthulhu', platforms: ['fanqie', 'zhihu'], source: '原创', tags: ['民宿', '时间', '旧物'],
  },
  {
    id: 't112', theme: '他逃出规则怪谈的方式，是把规则讲给NPC听。', title: '讲给NPC',
    premise: '副本NPC从不知道自己在副本里；一个玩家违规“剧透”后，整个副本的规则开始给NPC让路。',
    genre: 'infinite', platforms: ['qidian', 'zhihu'], source: '原创', tags: ['规则怪谈', 'NPC', '剧透'],
  },
  {
    id: 't113', theme: '父亲教他做假账，母亲教他做真账。', title: '两本账',
    premise: '会计世家的孩子从小同时学两套账；接班那天他发现，真账那本记的是这个家的良心。',
    genre: 'urban', platforms: ['zhihu', 'publish'], source: '出版向', tags: ['会计', '家风', '良心'],
  },
  {
    id: 't114', theme: '她保研那天退了学，去补三十年前妈妈没考完的试。', title: '补妈妈的试',
    premise: '母亲因故中断的高考成为全家禁忌；女儿推掉保研，以社会考生身份坐进同一个考场。',
    genre: 'urban', platforms: ['fanqie', 'zhihu'], source: '平台热题·番茄', tags: ['高考', '母女', '执念'],
  },
  {
    id: 't115', theme: '神以“被需要”为食，庙祝决定让全城不再需要。', title: '不再需要',
    premise: '庙祝发现香火越旺神越贪婪，开始悄悄帮信众自己解决问题；神像一天天变淡。',
    genre: 'xuanhuan', platforms: ['qidian', 'zhihu'], source: '原创', tags: ['神明', '依赖', '独立'],
  },
  {
    id: 't116', theme: '他给全城人代写道歉信，没有一封是给自己的。', title: '给自己的那封',
    premise: '代写先生帮千人道歉和解，最后死于一场本可避免的争执——他没给自己写那封。',
    genre: 'mystery', platforms: ['publish', 'zhihu'], source: '原创', tags: ['道歉', '代写', '遗憾'],
  },
  {
    id: 't117', theme: '宫宴的座位表，就是下一个十年的权力图。', title: '座位表',
    premise: '掌管宴席的女官从座位次序预判出三场政变，第一次她报了上去，第二次她决定改座位。',
    genre: 'palace', platforms: ['qidian', 'fanqie'], source: '原创', tags: ['宴席', '预判', '改局'],
  },
  {
    id: 't118', theme: '丧尸围城那晚，最先失控的是超市的价签。', title: '价签',
    premise: '末世第一天，超市老板连夜改价；三个平时最守规矩的常客做出了三种截然不同的选择。',
    genre: 'scifi', platforms: ['fanqie', 'qidian'], source: '原创', tags: ['末世', '人性', '价签'],
  },
  {
    id: 't119', theme: '她把亡夫的手机号续费了十年，今年来了陌生来电。', title: '陌生来电',
    premise: '运营商回收旧号，新号主拨通了这个打给亡夫的号码；两个陌生人在通话里互相接住了对方。',
    genre: 'romance', platforms: ['zhihu', 'fanqie'], source: '平台热题·知乎', tags: ['悼念', '号码', '陌生人'],
  },
  {
    id: 't120', theme: '剑修最锋利的一剑，砍向的是心魔假扮的恩人。', title: '斩恩人',
    premise: '心魔化作他最感激的人阻止他出剑；他必须一刀砍下去，并且从此承认没有人来救过他。',
    genre: 'xuanhuan', platforms: ['qidian', 'fanqie'], source: '原创', tags: ['心魔', '恩义', '真相'],
  },
];

function shuffle(list) {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export function drawThemes({ count = 3, platform = 'all', genre = '' } = {}) {
  let pool = THEME_POOL;
  if (platform && platform !== 'all') {
    const filtered = pool.filter((t) => (t.platforms || []).includes(platform));
    if (filtered.length) pool = filtered;
  }
  if (genre) {
    const same = pool.filter((t) => t.genre === genre);
    const rest = pool.filter((t) => t.genre !== genre);
    if (same.length) return [...shuffle(same), ...shuffle(rest)].slice(0, Math.max(1, count));
  }
  return shuffle(pool).slice(0, Math.max(1, count));
}

export function themeSourceLabel(source = '') {
  return source || '原创';
}

export function titleCandidates(theme, genre = '') {
  const raw = String(theme || '').replace(/[《》]/g, '').trim();
  const clause = raw.split(/[，,。；;：:？?！!]/)[0].trim();
  const head = (clause || raw).slice(0, 8) || '未命名';
  const genreWord = { mystery: '谜案', romance: '旧事', scifi: '未来', xianxia: '长生', history: '旧朝', palace: '深宫', farming: '日子', infinite: '规则' }[genre] || '旧事';
  return [...new Set([`《${head}》`, `《${head}·${genreWord}》`, `《${genreWord}：${head}》`])];
}

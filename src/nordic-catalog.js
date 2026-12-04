// Original, stylized assets inspired by Scandinavian home-office design.
// Sizes use the same scene units as the existing Barden room, not retail specifications.
export const NORDIC_CATALOG=[
  {id:'oak-desk',name:'浅木抽屉书桌',category:'桌椅',caption:'木色桌面 · 三格抽屉',w:2.1,d:1.02,h:1.28,surfaces:[1.28]},
  {id:'trestle-desk',name:'白桦支架书桌',category:'桌椅',caption:'轻盈支架 · 留出腿部空间',w:2.25,d:1.02,h:1.28,surfaces:[1.28]},
  {id:'swivel-chair',name:'鼠尾草办公椅',category:'桌椅',caption:'弧形靠背 · 五脚滚轮',w:.92,d:.94,h:1.7},
  {id:'bentwood-chair',name:'曲木阅读椅',category:'桌椅',caption:'弯木扶手 · 亚麻软垫',w:1.18,d:1.35,h:1.6,surfaces:[.66]},
  {id:'reading-bench',name:'软垫收纳长凳',category:'桌椅',caption:'坐下来 · 也收好杂物',w:1.95,d:.78,h:.86,surfaces:[.86]},
  {id:'linen-stool',name:'亚麻小脚凳',category:'桌椅',caption:'柔软方垫 · 温润木脚',w:.83,d:.72,h:.61,surfaces:[.61]},
  {id:'cube-shelf',name:'四格开放书架',category:'收纳',caption:'方格收纳 · 自由陈列',w:1.5,d:.56,h:1.62,surfaces:[.17,.87,1.62]},
  {id:'drawer-unit',name:'五层抽屉柜',category:'收纳',caption:'五层分类 · 凹口拉手',w:.8,d:.76,h:1.22,surfaces:[1.22]},
  {id:'rolling-cart',name:'三层收纳推车',category:'收纳',caption:'圆角托盘 · 随手推走',w:.76,d:.55,h:1.26,surfaces:[.25,.67,1.09]},
  {id:'glass-cabinet',name:'玻璃门矮柜',category:'收纳',caption:'透光柜门 · 木色框架',w:1.7,d:.65,h:1.46,surfaces:[.3,.82,1.46]},
  {id:'ladder-shelf',name:'梯形置物架',category:'收纳',caption:'四层搁板 · 上轻下稳',w:1.17,d:.78,h:2.3,surfaces:[.28,.88,1.48,2.08]},
  {id:'magazine-rack',name:'木质杂志架',category:'收纳',caption:'交叉木架 · 帆布书袋',w:.84,d:.55,h:.74},
  {id:'task-lamp',name:'折臂工作灯',category:'灯具',caption:'双段灯臂 · 小巧灯罩',w:.65,d:.48,h:.91,accessory:true,y:1.33,x:1.7,z:-1.8,parent:'desk'},
  {id:'paper-floor-lamp',name:'纸罩落地灯',category:'灯具',caption:'褶皱纸罩 · 柔和暖光',w:.87,d:.87,h:2.15},
  {id:'wall-shelf',name:'双层壁挂架',category:'墙面',caption:'两层浅木板 · 纤细支架',w:1.66,d:.4,h:.94,wall:true,y:1.75,z:-2.86,surfaces:[.08,.9]},
  {id:'pegboard',name:'洞洞收纳板',category:'墙面',caption:'挂钩与收纳杯 · 灵活整理',w:1.36,d:.3,h:1.12,wall:true,y:1.9,z:-2.86},
  {id:'wall-clock',name:'简约圆挂钟',category:'墙面',caption:'木色外圈 · 安静刻度',w:.72,d:.1,h:.72,wall:true,y:2.55,z:-2.86},
  {id:'woven-basket',name:'编织收纳篮',category:'摆件',caption:'自然藤色 · 双侧提手',w:.66,d:.5,h:.6,accessory:true},
  {id:'desk-organizer',name:'桌面文件架',category:'摆件',caption:'竖放文件 · 两层信盘',w:.69,d:.45,h:.5,accessory:true,y:1.33,x:2.4,z:-1.65,parent:'desk'},
  {id:'plant-stand',name:'木脚花架',category:'摆件',caption:'交叉木脚 · 陶盆绿叶',w:.72,d:.72,h:1.65}
].map(item=>({x:1.25,y:0,z:1.8,...item,library:true,defaultVisible:false,thumbnail:`assets/nordic-furniture/thumbnails/${item.id}.png`,model:`assets/nordic-furniture/models/${item.id}.glb`}));
export const NORDIC_BY_ID=Object.fromEntries(NORDIC_CATALOG.map(item=>[item.id,item]));
export const NORDIC_CATEGORIES=['全部','桌椅','收纳','灯具','墙面','摆件'];

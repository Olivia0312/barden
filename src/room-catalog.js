// Object bounds are expressed in the original 1902 × 827 room coordinates.
// Books belong to the bookcase, and curtain/glass belong to the window unit;
// all freestanding furnishings and accessories have their own layer.
export const ROOM_CATALOG = [
  {id:'rug',name:'波浪地毯',asset:'rug',x:340,y:716,width:1196,height:108},
  {id:'window',name:'窗与窗帘',asset:'window',x:565,y:28,width:510,height:360},
  {id:'bookcase',name:'绿漆书柜',asset:'bookcase',x:112,y:76,width:408,height:638},
  {id:'pinboard',name:'纸片笔记板',asset:'pinboard',x:1258,y:112,width:299,height:222},
  {id:'wall-art',name:'花卉装饰画',asset:'wall-art',x:1621,y:89,width:136,height:184},
  {id:'trailing-plant',name:'垂吊绿萝',asset:'trailing-plant',x:75,y:18,width:240,height:400,parent:'bookcase'},
  {id:'shelf-plant-top',name:'书柜上层盆栽',asset:'shelf-plant',x:367,y:145,width:130,height:120,parent:'bookcase'},
  {id:'shelf-plant-bottom',name:'书柜下层盆栽',asset:'shelf-plant',x:167,y:434,width:130,height:135,parent:'bookcase'},
  {id:'floor-lamp',name:'落地灯',asset:'floor-lamp',x:1017,y:225,width:200,height:482},
  {id:'armchair',name:'红色扶手椅',asset:'armchair',x:760,y:355,width:355,height:360},
  {id:'cushion',name:'条纹靠垫',asset:'cushion',x:877,y:431,width:168,height:139,parent:'armchair'},
  {id:'hibiscus-plant',name:'扶桑花盆栽',asset:'hibiscus-plant',x:522,y:399,width:209,height:320},
  {id:'desk',name:'粉色书桌',asset:'desk',x:1210,y:455,width:512,height:276},
  {id:'floor-plant',name:'落地绿植',asset:'floor-plant',x:1656,y:241,width:245,height:475},
  {id:'desk-chair',name:'绿色书椅',asset:'desk-chair',x:1389,y:478,width:176,height:264},
  {id:'side-table',name:'圆边小桌',asset:'side-table',x:638,y:589,width:190,height:140},
  {id:'teacup',name:'咖啡杯与碟',asset:'teacup',x:707,y:561,width:70,height:55,parent:'side-table'},
  {id:'desk-lamp',name:'桌上台灯',asset:'desk-lamp',x:1241,y:341,width:155,height:138,parent:'desk'},
  {id:'closed-book',name:'桌上的书',asset:'closed-book',x:1320,y:441,width:106,height:39,parent:'desk'},
  {id:'vase',name:'一枝小花',asset:'vase',x:1558,y:332,width:72,height:144,parent:'desk'}
];
export const ROOM_BY_ID = Object.fromEntries(ROOM_CATALOG.map(item=>[item.id,item]));

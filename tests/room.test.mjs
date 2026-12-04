import test from 'node:test';
import assert from 'node:assert/strict';
import {ROOM,normalizeRoom,cameraGeometry,zoomAt,dragSnapshot,moveLayer,restoreDrag,reorderLayer,setLayerVisible,layerIsHit} from '../src/room-geometry.js';
import {ROOM_CATALOG,ROOM_BY_ID} from '../src/room-catalog.js';

test('全景在不同竖屏尺寸下完整包含房间，拖动到边界不会露空',()=>{
  for(const size of [{width:320,height:360},{width:390,height:520},{width:430,height:680}]){
    const whole=cameraGeometry({zoom:0},size);
    assert.ok(Math.abs(whole.visibleWidth-ROOM.width)<1e-8);
    assert.ok(Math.abs(whole.frame.width-ROOM.width)<1e-8);
    assert.equal(whole.frame.height,ROOM.height);
    for(const x of [-10000,10000]){
      const g=cameraGeometry({x,y:-10000,zoom:1.7},size);
      assert.ok(g.tx<=1e-8);
      assert.ok(g.tx+ROOM.width*g.scale>=size.width-1e-8);
      assert.ok(g.ty<=1e-8);
      assert.ok(g.ty+ROOM.height*g.scale>=size.height-1e-8);
    }
  }
});

test('以手指所在位置缩放时，手指下面的房间位置不变',()=>{
  const size={width:390,height:520},camera={x:1000,y:410,zoom:1.2},point={x:140,y:300};
  const before=cameraGeometry(camera,size),after=cameraGeometry(zoomAt(camera,size,1.5,point),size);
  assert.ok(Math.abs((point.x-before.tx)/before.scale-(point.x-after.tx)/after.scale)<1e-8);
  assert.ok(Math.abs((point.y-before.ty)/before.scale-(point.y-after.ty)/after.scale)<1e-8);
});

test('每个图层都可独立移动；坐标使用真实缩放，始终留在房间内',()=>{
  for(const definition of ROOM_CATALOG){
    const model=normalizeRoom(),id=definition.id,before={...model.items[id]};
    moveLayer(model,id,dragSnapshot(model,id),12,5,.5);
    assert.ok(model.items[id].x!==before.x||model.items[id].y!==before.y,id+' should move');
    moveLayer(model,id,dragSnapshot(model,id),99999,-99999,.5);
    for(const [key,item] of Object.entries(model.items)){
      assert.ok(item.x>=0&&item.x+ROOM_BY_ID[key].width<=ROOM.width+1e-8);
      assert.ok(item.y>=0&&item.y+ROOM_BY_ID[key].height<=ROOM.height+1e-8);
    }
  }
  const model=normalizeRoom(),x=model.items.vase.x;
  moveLayer(model,'vase',dragSnapshot(model,'vase'),20,0,.5);
  assert.equal(model.items.vase.x,x+40);assert.equal(model.items.vase.parent,null);
});

test('搬动家具携带依附摆件，单独移动摆件后解除跟随，双指操作可回滚',()=>{
  const model=normalizeRoom(),original=structuredClone(model);
  const snapshot=dragSnapshot(model,'desk');
  moveLayer(model,'desk',snapshot,-100,0);
  assert.equal(model.items.vase.x,original.items.vase.x-100);
  assert.equal(model.items['desk-lamp'].x,original.items['desk-lamp'].x-100);
  assert.equal(model.items['desk-chair'].x,original.items['desk-chair'].x);
  restoreDrag(model,snapshot);assert.deepEqual(model,original);
  moveLayer(model,'vase',dragSnapshot(model,'vase'),10,0);
  const vaseX=model.items.vase.x;
  moveLayer(model,'desk',dragSnapshot(model,'desk'),-100,0);
  assert.equal(model.items.vase.x,vaseX);
});

test('收起和放回家具保留摆件原有可见性；前后层级保存完整',()=>{
  const model=normalizeRoom();model.items['desk-lamp'].visible=false;
  setLayerVisible(model,'desk',false);
  assert.equal(model.items.vase.visible,false);
  setLayerVisible(model,'desk',true);
  assert.equal(model.items.vase.visible,true);assert.equal(model.items['desk-lamp'].visible,false);
  reorderLayer(model,'desk','front');
  assert.ok(model.order.indexOf('desk')>model.order.indexOf('armchair'));
  assert.ok(model.order.indexOf('vase')>model.order.indexOf('desk'));
  reorderLayer(model,'desk','back');assert.equal(model.order[0],'desk');
  assert.deepEqual(normalizeRoom(model),model);
});

test('透明区域不拦截下层家具的点选',()=>{
  const mask={width:2,height:2,alpha:new Uint8Array([0,255,255,0])},item={x:10,y:20},definition={width:20,height:20};
  assert.equal(layerIsHit(definition,item,12,22,mask),false);
  assert.equal(layerIsHit(definition,item,22,22,mask),true);
  assert.equal(layerIsHit(definition,item,9,22,mask),false);
});

test('旧花瓶位置和隐藏状态迁移，异常坐标和层序得到修复',()=>{
  const old={version:1,vase:{x:1600,y:490,visible:false}},copy=structuredClone(old),model=normalizeRoom(old);
  assert.equal(model.items.vase.x,1566);assert.equal(model.items.vase.y,340);assert.equal(model.items.vase.visible,false);
  assert.equal(model.order.length,20);assert.deepEqual(old,copy);
  const malformed=normalizeRoom({items:{vase:{x:NaN,y:Infinity,parent:'vase'}},order:['vase','vase','unknown']});
  assert.equal(malformed.order.length,20);assert.equal(new Set(malformed.order).size,20);
  assert.equal(malformed.items.vase.parent,null);assert.equal(malformed.items.vase.x,ROOM_BY_ID.vase.x);
});

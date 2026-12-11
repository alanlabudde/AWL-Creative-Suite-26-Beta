import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { buildGrid, kisGraph, parsePacket, polygonArea, type GridPacket, type Segment } from './geometry';
import { mixLineColors } from './line-colors';
import { colorFaces, faceAdjacency, palettes } from './coloring';

function packet(segments: Segment[] = [], width = 100, height = 100): GridPacket {
  return { format: 'conway-way-grid', version: 1, source: 'Test', width, height, segments };
}
function line(x: number, y: number, u: number, v: number): Segment {
  return { a: { x, y }, b: { x: u, y: v }, color: '#ff88aa', family: 'test' };
}
test('frame alone is a closed polygon', () => {
  const g = buildGrid(packet());
  assert.equal(g.vertices.length, 4); assert.equal(g.edges.length, 4); assert.equal(g.faces.length, 1);
});
test('crossings and bounding-box intersections are shared vertices', () => {
  const g = buildGrid(packet([line(50, -100, 50, 200), line(-100, 50, 200, 50)]));
  assert.equal(g.vertices.length, 9); assert.equal(g.edges.length, 12); assert.equal(g.faces.length, 4);
  assert.equal(g.edges.filter(e => e.kind === 'frame').length, 8);
  assert.equal(g.area, 10_000);
  for (const point of [{ x: 50, y: 0 }, { x: 100, y: 50 }, { x: 50, y: 100 }, { x: 0, y: 50 }]) {
    const id = g.vertices.findIndex(v => v.x === point.x && v.y === point.y);
    assert.equal(g.edges.filter(e => e.a === id || e.b === id).length, 3);
  }
});
test('opposite and overlapping duplicate lines are merged', () => {
  const g = buildGrid(packet([line(50,-10,50,110),line(50,110,50,-10),line(50,20,50,80)]));
  assert.equal(g.faces.length,2); assert.equal(g.area,10_000);
  assert.equal(new Set(g.edges.map(e=>[e.a,e.b].sort((a,b)=>a-b).join(':'))).size,g.edges.length);
});
test('higher-fold line arrangement tiles HDTV without overlap and obeys Euler', () => {
  const lines: Segment[] = [];
  for (let i=0;i<7;i++) {
    const angle = Math.PI*i/7, x=Math.cos(angle), y=Math.sin(angle);
    for(let n=-3;n<=3;n++) lines.push(line(80+x*n*15-y*300,45+y*n*15+x*300,80+x*n*15+y*300,45+y*n*15-x*300));
  }
  const g=buildGrid(packet(lines,160,90));
  assert.ok(g.faces.length>100);
  assert.ok(Math.abs(g.area-14400)<1e-7);
  assert.equal(g.vertices.length-g.edges.length+g.faces.length,1);
  assert.ok(g.faces.every(f=>polygonArea(f,g.vertices)>0));
  // Every split edge borders two cells, except frame edges which border one.
  const uses=new Map<string,number>();
  for(const f of g.faces) for(let i=0;i<f.length;i++){
    const key=[f[i],f[(i+1)%f.length]].sort((a,b)=>a-b).join(':');uses.set(key,(uses.get(key)??0)+1);
  }
  for(const e of g.edges) assert.equal(uses.get([e.a,e.b].sort((a,b)=>a-b).join(':')),e.kind==='frame'?1:2);
});
test('Kis is flat, non-destructive, preserves area and original styles', () => {
  const g=buildGrid(packet([line(50,-10,50,110)])), saved=JSON.stringify(g), k=kisGraph(g);
  assert.equal(JSON.stringify(g),saved); assert.equal(k.faces.length,8);
  assert.ok(k.faces.every(f=>f.length===3&&polygonArea(f,k.vertices)>0));
  assert.ok(Math.abs(k.faces.reduce((a,f)=>a+polygonArea(f,k.vertices),0)-g.area)<1e-8);
  assert.deepEqual(k.edges.slice(0,g.edges.length),g.edges);
});
test('corner intersections do not duplicate frame vertices',()=>{
  const g=buildGrid(packet([line(-10,-10,110,110)]));
  assert.equal(g.vertices.length,4);assert.equal(g.faces.length,2);
});
test('invalid packets and unsafe density fail explicitly',()=>{
  assert.throws(()=>parsePacket('{}'),/Expected/);
  assert.throws(()=>buildGrid(packet(Array.from({length:701},()=>line(0,0,100,100)))),/at most/);
  assert.throws(()=>buildGrid(packet([line(NaN,0,1,2)])),/invalid coordinates/);
});

test('actual Approximation Again export hands off vector lines and its frame', async () => {
  const html=readFileSync(new URL('../../../public/approximation-again.html',import.meta.url),'utf8');
  const start=html.indexOf('window.exportConwayGrid = async function');
  const end=html.indexOf('function readScaffoldParams()',start);
  let copied='', stored='', shown=false;
  const elements: Record<string, {checked?:boolean;value?:string;textContent?:string;src?:string}> = {
    chkGridScaffold:{checked:true},conwayExportStatus:{},conwayExportText:{},conwayOpenLink:{},
    conwayWindowFrame:{},
  };
  const context=vm.createContext({
    window:{open:()=>{throw new Error('Must not open a browser tab');},openConwayWindow:()=>{shown=true;}},
    URL,location:{href:'https://example.test/approximation-again.html'},
    sessionStorage:{setItem:(_key:string,text:string)=>{stored=text;}},
    document:{getElementById:(id:string)=>elements[id]},
    canvas:{width:100,height:100},
    readScaffoldParams:()=>({
      families:[{angle:0,phaseIndex:0},{angle:Math.PI/2,phaseIndex:1}],
      layers:[{layer:0,frequency:2*Math.PI/25,betaPhase:0}],
      phase:0,alpha:0,baseScale:100,pLeft:-50,pRight:50,pBottom:-50,pTop:50,
    }),
    getScaffoldLayerWidths:()=>[1],directionalLayerControlId:()=>'',secondaryScaffoldFamilies:()=>[],
    projectBaseToCanvas:(x:number,y:number)=>({px:x+50,py:50-y}),
    navigator:{clipboard:{writeText:async(text:string)=>{copied=text;}}},
  });
  vm.runInContext(html.slice(start,end),context);
  await context.window.exportConwayGrid(true);
  const p=parsePacket(copied), g=buildGrid(p);
  assert.equal(p.source,'Approximation Again');assert.equal(p.width,100);
  assert.equal(g.faces.length,16);assert.ok(Math.abs(g.area-10_000)<1e-8);
  assert.match(elements.conwayExportStatus.textContent!,/Copied/);
  await context.window.exportConwayGrid(false);
  const target=new URL(elements.conwayWindowFrame.src!);
  assert.equal(target.pathname,'/conway-way');
  assert.equal(target.searchParams.get('embedded'),'1');
  assert.equal(shown,true);
  assert.deepEqual(parsePacket(stored),p);
  assert.match(elements.conwayExportStatus.textContent!,/inside this app/);
});

test('new lines mix one, two or three distinct source colors, never counting duplicates twice',()=>{
  assert.equal(mixLineColors(['#ff0000']),'#ff0000');
  assert.equal(mixLineColors(['#ff0000','#00ff00']),'#bcbc00');
  assert.equal(mixLineColors(['#ff0000','#00ff00','#0000ff']),'#9c9c9c');
  assert.equal(mixLineColors(['#ff0000','#ff0000','#00ff00']),'#bcbc00');
  assert.equal(mixLineColors(['#FF0000','#ff0000']),'#ff0000');
});

test('Kis inherits all incident source line colors and excludes artificial frame colors',()=>{
  const red={...line(50,-10,50,110),color:'#ff0000'};
  const green={...line(-10,50,110,50),color:'#00ff00'};
  const blue={...line(-10,-10,110,110),color:'#0000ff'};
  const g=buildGrid(packet([red,green,blue])), k=kisGraph(g);
  const center=g.vertices.findIndex(p=>Math.abs(p.x-50)<1e-8&&Math.abs(p.y-50)<1e-8);
  const boundary=g.vertices.findIndex(p=>p.x===50&&p.y===0);
  const centerSpokes=k.edges.filter(e=>e.kind==='kis'&&e.a===center);
  assert.ok(centerSpokes.length>0);assert.ok(centerSpokes.every(e=>e.color==='#9c9c9c'));
  assert.ok(k.edges.filter(e=>e.kind==='kis'&&e.a===boundary).every(e=>e.color==='#ff0000'));
  assert.deepEqual(k.edges.slice(0,g.edges.length),g.edges);
  assert.equal(k.faceParents?.length,k.faces.length);
  k.faces.forEach((face,i)=>assert.ok(g.faces[k.faceParents![i]].includes(face[0])));
});

test('overlapping colored segments retain their colors for subsequent mixed inheritance',()=>{
  const g=buildGrid(packet([{...line(50,-10,50,110),color:'#ff0000'},{...line(50,110,50,-10),color:'#00ff00'}]));
  const k=kisGraph(g);
  const boundary=g.vertices.findIndex(p=>p.x===50&&p.y===0);
  assert.ok(k.edges.filter(e=>e.kind==='kis'&&e.a===boundary).every(e=>e.color==='#bcbc00'));
});

test('adjacency fills differ across shared edges and recoloring never changes line colors',()=>{
  const segments:Segment[]=[];
  for(let i=0;i<5;i++)for(let n=-2;n<=2;n++){
    const a=Math.PI*i/5,x=Math.cos(a),y=Math.sin(a);
    segments.push(line(50+x*n*15-y*200,50+y*n*15+x*200,50+x*n*15+y*200,50+y*n*15-x*200));
  }
  const g=buildGrid(packet(segments)),before=JSON.stringify(g),neighbors=faceAdjacency(g);
  for(const palette of palettes) for(const seed of [1,2,10]){
    const colors=colorFaces(g,'adjacent',palette.colors,seed);
    neighbors.forEach((list,id)=>list.forEach(n=>assert.notEqual(colors[id],colors[n])));
  }
  const first=colorFaces(g,'random',palettes[0].colors,1);
  assert.deepEqual(first,colorFaces(g,'random',palettes[0].colors,1));
  assert.notDeepEqual(first,colorFaces(g,'random',palettes[0].colors,2));
  assert.equal(JSON.stringify(g),before);
});

'use strict';

const $ = id => document.getElementById(id);
const stops = {
  O:{name:'Обсерватория',x:110,y:115}, U:{name:'Университет',x:270,y:110},
  H:{name:'Площадь Маяка',x:415,y:233}, E:{name:'Восточная',x:607,y:132},
  D:{name:'Северный сад',x:710,y:142}, P:{name:'Порт',x:194,y:341},
  M:{name:'Депо',x:405,y:382}, R:{name:'Речной вокзал',x:588,y:340},
  L:{name:'Лесная',x:710,y:345}
};
const lines = {
  A:{name:'Автобус 12',color:'#f9a855',stops:['O','U','H']},
  T:{name:'Трамвай 4',color:'#8ce4c5',stops:['H','E','D']},
  B:{name:'Автобус 7',color:'#a9a7ff',stops:['H','M','R','L']},
  C:{name:'Автобус 21',color:'#fa8ba5',stops:['P','M','R','E']}
};
const clock = value => {
  const match = /^(\d{2}):(\d{2})$/.exec(value);
  if (!match) return NaN;
  return Number(match[1])*60+Number(match[2]);
};
const trips = [
  ['a1','A',['23:19','23:23','23:28']],['a2','A',['23:32','23:36','23:41']],
  ['t1','T',['23:30','23:36','23:41']],['t2','T',['23:45','23:51','23:56']],
  ['b1','B',['23:37','23:42','23:47','23:53']],['b2','B',['23:51','23:56','00:01','00:07']],
  ['c1','C',['23:30','23:36','23:42','23:50']],['c2','C',['23:53','23:59','00:05','00:13']]
].map(([id,line,times]) => ({
  id,line,times:times.map(time => serviceTime(time))
}));
const walks = [
  ['O','U',13],['U','H',17],['O','P',23],['H','M',12],['E','D',12],
  ['R','L',12],['E','R',16],['P','M',16]
];
const scenarios = [
  {name:'Опоздание автобуса',from:'O',to:'D',time:'23:30',kind:'delay',target:'a2',delay:4},
  {name:'Закрытие остановки',from:'P',to:'D',time:'23:25',kind:'closure',target:'E',delay:0},
  {name:'Отмена трамвая',from:'U',to:'D',time:'23:35',kind:'cancel',target:'t2',delay:0}
];

function serviceTime(value) {
  const time = clock(value);
  return time < 5*60 ? time+1440 : time;
}

function format(time) {
  const local = time%1440;
  return String(Math.floor(local/60)).padStart(2,'0')+':'+String(local%60).padStart(2,'0');
}

function schedule(change) {
  const result = trips.filter(trip => change.kind!=='cancel'||trip.id!==change.target)
    .map(trip => ({
      ...trip,
      times:trip.times.map(time => time+(change.kind==='delay'&&trip.id===change.target?change.delay:0))
    }));
  let hold = 0;
  if (change.kind==='delay'&&change.target==='a2'&&change.hold) {
    const incoming = result.find(trip => trip.id==='a2');
    const onward = result.find(trip => trip.id==='t2');
    const needed = incoming.times.at(-1)+2-onward.times[0];
    if (needed>0 && needed<=3) {
      hold = needed;
      onward.times = onward.times.map(time => time+hold);
    }
  }
  return {trips:result,closed:change.kind==='closure'?change.target:null,hold};
}

// Search arrival states separately after walking and riding. After leaving a
// vehicle, passengers need two minutes to board another one.
function route(network,from,to,start) {
  if (!Number.isFinite(start)) return null;
  const queue = [{stop:from,time:start,ride:false,legs:[]}];
  const best = new Map([[from+'/false',start]]);
  function add(stop,time,ride,legs,leg) {
    const key = stop+'/'+ride;
    if (time >= (best.get(key)??Infinity)) return;
    best.set(key,time);
    queue.push({stop,time,ride,legs:[...legs,leg]});
  }
  while (queue.length) {
    queue.sort((a,b) => b.time-a.time);
    const current = queue.pop();
    if (current.time!==best.get(current.stop+'/'+current.ride)) continue;
    if (current.stop===to) return {arrival:current.time,legs:current.legs};
    const {stop,time,legs} = current;
    for (const [a,b,minutes] of walks) {
      const next = stop===a?b:stop===b?a:null;
      if (next) add(next,time+minutes,false,legs,{from:stop,to:next,start:time,end:time+minutes});
    }
    if (stop===network.closed) continue;
    for (const trip of network.trips) {
      const sequence = lines[trip.line].stops;
      const index = sequence.indexOf(stop);
      if (index<0 || trip.times[index]<time+(current.ride?2:0)) continue;
      for (let i=index+1;i<sequence.length;i++) {
        const next=sequence[i];
        if (next===network.closed) continue;
        add(next,trip.times[i],true,legs,{
          from:stop,to:next,start:trip.times[index],end:trip.times[i],line:trip.line,via:sequence.slice(index,i+1)
        });
      }
    }
  }
  return null;
}

function node(tag,text) {
  const element=document.createElement(tag);
  if (text!==undefined) element.textContent=text;
  return element;
}

function options(select,entries,value) {
  select.replaceChildren(...entries.map(([key,label]) => new Option(label,key)));
  if (entries.some(([key]) => key===value)) select.value=value;
}

function updateTargets(value) {
  const kind=$('kind').value;
  $('targetLabel').hidden=kind==='none';
  $('targetTitle').textContent=kind==='closure'?'Остановка':'Рейс';
  $('delayLabel').hidden=kind!=='delay';
  options($('target'),kind==='closure'?stopOptions:trips.map(trip => [
    trip.id,lines[trip.line].name+' · '+format(trip.times[0])+' · '+stops[lines[trip.line].stops[0]].name
  ]),value);
}

function selectScenario(scenario) {
  $('from').value=scenario.from;
  $('to').value=scenario.to;
  $('time').value=scenario.time;
  $('kind').value=scenario.kind;
  $('delay').value=scenario.delay;
  $('hold').checked=false;
  updateTargets(scenario.target);
  refresh();
}

function showRoute(id,title,data,start) {
  const card=$(id);
  card.replaceChildren(node('h3',title));
  if (!data) {
    card.append(node('p','Маршрута нет.'));
    return;
  }
  const walksOnly=!data.legs.some(leg => leg.line);
  const rides=data.legs.filter(leg => leg.line).length;
  card.append(node('p','Прибытие '+format(data.arrival)+' · '+(data.arrival-start)+' мин · '+
    (walksOnly?'пешком':('пересадок: '+Math.max(0,rides-1)))));
  const list=node('ol');
  let previous=start;
  for (const leg of data.legs) {
    const name=leg.line?lines[leg.line].name:'Пешком';
    if (leg.start>previous) list.append(node('li','Ожидание · '+(leg.start-previous)+' мин'));
    list.append(node('li',format(leg.start)+'–'+format(leg.end)+' · '+name+' · '+
      stops[leg.from].name+' → '+stops[leg.to].name));
    previous=leg.end;
  }
  if (data.legs.length) card.append(list);
}

function timeline(routes,start) {
  const end=Math.max(start+1,...routes.map(data => data?.arrival??start));
  $('timeline').replaceChildren(...routes.map((data,index) => {
    const row=node('div');
    row.className='timeRow';
    const track=node('div');
    track.className='track';
    track.setAttribute('aria-hidden','true');
    row.append(node('span',index?'После сбоя':'По расписанию'),track);
    let cursor=start;
    function segment(minutes,color,title) {
      if (!minutes) return;
      const bar=node('span');
      bar.style.width=minutes/(end-start)*100+'%';
      bar.style.background=color;
      bar.title=title+' · '+minutes+' мин';
      track.append(bar);
    }
    for (const leg of data?.legs??[]) {
      segment(leg.start-cursor,'#597080','Ожидание');
      segment(leg.end-leg.start,leg.line?lines[leg.line].color:'#e4edf1',leg.line?lines[leg.line].name:'Пешком');
      cursor=leg.end;
    }
    return row;
  }));
}

const canvas=$('map');
const ctx=canvas.getContext('2d');

function stroke(ids,color,width,dash=[]) {
  ctx.strokeStyle=color;
  ctx.lineWidth=width;
  ctx.lineCap='round';
  ctx.setLineDash(dash);
  ctx.beginPath();
  ids.forEach((id,index) => {
    const {x,y}=stops[id];
    if (index) ctx.lineTo(x,y);
    else ctx.moveTo(x,y);
  });
  ctx.stroke();
  ctx.setLineDash([]);
}

function drawMap(data,network,from,to) {
  ctx.fillStyle='#0c1921';
  ctx.fillRect(0,0,800,470);
  ctx.fillStyle='#122f40';
  ctx.beginPath();
  ctx.moveTo(0,185);ctx.bezierCurveTo(320,130,480,368,800,238);
  ctx.lineTo(800,275);ctx.bezierCurveTo(480,404,320,176,0,222);
  ctx.fill();
  for (const [a,b] of walks) stroke([a,b],'#46616f',2,[4,6]);
  for (const line of Object.values(lines)) stroke(line.stops,line.color+'85',4);
  for (const leg of data?.legs??[]) {
    stroke(leg.via??[leg.from,leg.to],leg.line?lines[leg.line].color:'#edf3f4',7,leg.line?[]:[5,9]);
  }
  for (const [id,stop] of Object.entries(stops)) {
    const closed=id===network.closed;
    ctx.fillStyle=closed?'#ff8d8d':id===from||id===to?'#80eacb':'#e4edf1';
    ctx.beginPath();ctx.arc(stop.x,stop.y,closed?9:6,0,Math.PI*2);ctx.fill();
    ctx.fillStyle='#ebf5f7';
    ctx.font='15px system-ui';
    ctx.textAlign='center';
    ctx.fillText(stop.name,stop.x,stop.y+(id==='E'?-16:24));
    if (closed) {
      ctx.fillStyle='#2d1f24';
      ctx.fillText('×',stop.x,stop.y+5);
    }
  }
}

function refresh() {
  const from=$('from').value,to=$('to').value,time=$('time').value;
  const start=serviceTime(time);
  const change={kind:$('kind').value,target:$('target').value,delay:Number($('delay').value),hold:$('hold').checked};
  $('minutes').textContent=change.delay+' мин';
  $('holdLabel').hidden=change.kind!=='delay'||change.target!=='a2';
  const network=schedule(change);
  $('holdNote').textContent=$('holdLabel').hidden?'':
    network.hold?'Трамвай 4 отправится на '+network.hold+' мин позже.':
    change.hold?'Пересадка не требует ожидания или задержка больше 3 минут.':'Правило применяется к последнему трамваю 4.';
  const base=route(schedule({}),from,to,start), changed=route(network,from,to,start);
  showRoute('base','По расписанию',base,start);
  showRoute('changed','С учётом изменений',changed,start);
  timeline([base,changed],start);
  drawMap(changed,network,from,to);
  const diff=base&&changed?changed.arrival-base.arrival:null;
  const missed=base?.legs.find((leg,index) => {
    if (!leg.line || !base.legs[index-1]?.line) return false;
    const planned=trips.find(trip=>trip.line===leg.line&&trip.times.includes(leg.start));
    const incoming=base.legs[index-1];
    const feeder=trips.find(trip=>trip.line===incoming.line&&trip.times.includes(incoming.start));
    const actualFeeder=network.trips.find(trip=>trip.id===feeder?.id);
    const actual=network.trips.find(trip=>trip.id===planned?.id);
    if (!actual||!actualFeeder||network.closed===leg.from) return true;
    const transfer=lines[leg.line].stops.indexOf(leg.from);
    const drop=lines[incoming.line].stops.indexOf(incoming.to);
    return actualFeeder.times[drop]+2>actual.times[transfer];
  });
  $('summary').textContent=!time?'Укажи время выхода.':from===to?'Ты уже на выбранной остановке.':
    (diff===null?'Невозможно сравнить время прибытия.':diff===0?'Время прибытия не изменилось.':
    'Прибытие на '+Math.abs(diff)+' мин '+(diff>0?'позже.':'раньше.'))+
    (missed?' Пересадка на '+lines[missed.line].name.toLowerCase()+' на остановке «'+stops[missed.from].name+'» сорвалась.':'');
  for (const [index,button] of [...$('presets').children].entries()) {
    const scenario=scenarios[index];
    const matches=from===scenario.from&&to===scenario.to&&time===scenario.time&&change.kind===scenario.kind&&
      change.target===scenario.target&&(change.kind!=='delay'||change.delay===scenario.delay)&&!change.hold;
    button.setAttribute('aria-pressed',String(matches));
  }
}

const stopOptions=Object.entries(stops).map(([id,stop]) => [id,stop.name]);
options($('from'),stopOptions);
options($('to'),stopOptions);
for (const scenario of scenarios) {
  const button=node('button',scenario.name);
  button.onclick=()=>selectScenario(scenario);
  $('presets').append(button);
}
for (const [name,color] of [...Object.values(lines).map(line=>[line.name,line.color]),['Пешком','#edf3f4'],['Ожидание','#597080']]) {
  const label=node('span'), dot=node('span');
  dot.className='dot';dot.style.background=color;
  label.append(dot,name);$('legend').append(label);
}
$('kind').addEventListener('change',()=>{updateTargets();refresh()});
for (const id of ['from','to','time','target','delay','hold']) $(id).addEventListener('input',refresh);
selectScenario(scenarios[0]);

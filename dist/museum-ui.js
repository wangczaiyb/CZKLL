window.MuseumUI = class MuseumUI {
  constructor() {
    this.pageFiles={'黑龙江':'heilongjiang.html','吉林':'jilin.html','辽宁':'liaoning.html','内蒙古':'neimenggu.html'};
    this.searchPage=0;
    this.map=null;
    this.buildRegions();this.bindDialogs();this.bindNavigation();this.bindSearch();
    const card=document.getElementById('mapHoverCard');
    card.addEventListener('pointerenter',()=>clearTimeout(this.hoverTimer));
    card.addEventListener('pointerleave',()=>this.hideHover());
    document.getElementById('museumSources').innerHTML=MUSEUM.sourceNames.map(name=>`<p class="source-name">${this.escape(name)}</p>`).join('');
    document.querySelector('.hero-landscape').style.backgroundImage=`url("${MUSEUM.assets.A2}")`;
  }
  escape(value) {
    return String(value??'').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
  }
  detailUrl(record) {return this.pageFiles[record.province || record.region]+'?site='+encodeURIComponent(record.id);}
  toast(text) {
    const element=document.getElementById('museumToast');element.textContent=text;element.classList.add('show');
    clearTimeout(this.toastTimer);this.toastTimer=setTimeout(()=>element.classList.remove('show'),3200);
  }
  buildRegions() {
    const entries=Object.entries(MUSEUM.stats.regions);
    document.getElementById('regionFocusButtons').innerHTML=entries.map(([name,count])=>`<a class="region-focus-button" data-focus-region="${name}" href="${this.pageFiles[name]}"><span>${name==='内蒙古'?'内蒙古东部':name}</span><small>${count} 条</small></a>`).join('');
    this.buildRegionPie(entries);
    document.querySelector('.fallback-regions').innerHTML=entries.map(([name])=>`<a href="${this.pageFiles[name]}">${name}</a>`).join('');
  }
  buildRegionPie(entries) {
    const total=entries.reduce((sum,[,count])=>sum+count,0);
    const colors=['#D8AF65','#BB5C54','#66AAA0','#A18ABD'];
    const cx=180,cy=118,rx=150,ry=78,depth=16,innerRx=76,innerRy=39.5;
    const point=angle=>[cx+rx*Math.cos(angle),cy+ry*Math.sin(angle)];
    const innerPoint=angle=>[cx+innerRx*Math.cos(angle),cy+innerRy*Math.sin(angle)];
    const pair=([x,y])=>`${x.toFixed(2)},${y.toFixed(2)}`;
    const tint=(hex,amount)=>{
      const channels=[1,3,5].map(index=>parseInt(hex.slice(index,index+2),16));
      return '#'+channels.map(value=>Math.round(amount>0?value+(255-value)*amount:value*(1+amount)).toString(16).padStart(2,'0')).join('');
    };
    let angle=-Math.PI/2;
    const slices=entries.map(([name,count],index)=>{
      const start=angle;angle+=count/total*Math.PI*2;
      const end=angle,mid=(start+end)/2;
      return {name,label:name==='内蒙古'?'内蒙古东部':name,count,index,start,end,mid,color:colors[index],percent:(count/total*100).toFixed(1)};
    });
    const definitions=slices.map(slice=>`<linearGradient id="hero-pie-top-${slice.index}" x1="0" y1="0" x2=".4" y2="1"><stop stop-color="${tint(slice.color,.3)}"/><stop offset=".45" stop-color="${slice.color}"/><stop offset="1" stop-color="${tint(slice.color,-.13)}"/></linearGradient><linearGradient id="hero-pie-side-${slice.index}" x1="0" y1="0" x2="0" y2="1"><stop stop-color="${tint(slice.color,-.25)}"/><stop offset="1" stop-color="${tint(slice.color,-.58)}"/></linearGradient>`).join('');
    const sectors=[...slices].sort((a,b)=>Math.sin(a.mid)-Math.sin(b.mid)).map(slice=>{
      const inset=.007,startAngle=slice.start+inset,endAngle=slice.end-inset;
      const start=point(startAngle),end=point(endAngle),innerStart=innerPoint(startAngle),innerEnd=innerPoint(endAngle),large=endAngle-startAngle>Math.PI?1:0;
      const top=`M${pair(start)} A${rx},${ry} 0 ${large} 1 ${pair(end)} L${pair(innerEnd)} A${innerRx},${innerRy} 0 ${large} 0 ${pair(innerStart)} Z`;
      const radial=(outer,inner)=>`M${pair(outer)} L${pair(inner)} L${pair([inner[0],inner[1]+depth])} L${pair([outer[0],outer[1]+depth])} Z`;
      let side='';
      for(let turn=-1;turn<=1;turn++){
        const frontStart=Math.max(startAngle,Math.PI*2*turn);
        const frontEnd=Math.min(endAngle,Math.PI+Math.PI*2*turn);
        if(frontEnd<=frontStart)continue;
        const a=point(frontStart),b=point(frontEnd);
        side+=`<path d="M${pair(a)} A${rx},${ry} 0 0 1 ${pair(b)} L${pair([b[0],b[1]+depth])} A${rx},${ry} 0 0 0 ${pair([a[0],a[1]+depth])} Z" fill="url(#hero-pie-side-${slice.index})"/>`;
      }
      let innerWall='';
      for(let turn=-1;turn<=1;turn++){
        const backStart=Math.max(startAngle,Math.PI+Math.PI*2*turn),backEnd=Math.min(endAngle,Math.PI*2+Math.PI*2*turn);
        if(backEnd<=backStart)continue;
        const a=innerPoint(backStart),b=innerPoint(backEnd);
        innerWall+=`<path d="M${pair(a)} A${innerRx},${innerRy} 0 0 1 ${pair(b)} L${pair([b[0],b[1]+depth])} A${innerRx},${innerRy} 0 0 0 ${pair([a[0],a[1]+depth])} Z" fill="${tint(slice.color,-.58)}"/>`;
      }
      const small=Number(slice.percent)<8;
      const labelSide=Math.cos(slice.mid)<0?-1:1;
      const labelY=Math.sin(slice.mid)<0?20:cy+ry+depth+15;
      const elbowX=cx+labelSide*35,labelX=elbowX+labelSide*31;
      const label=small?`<path class="hero-pie-label-line" d="M${(cx+rx*.92*Math.cos(slice.mid)).toFixed(2)},${(cy+ry*.92*Math.sin(slice.mid)).toFixed(2)} L${elbowX},${labelY} H${labelX}"/><text x="${labelX+labelSide*5}" y="${labelY}" style="text-anchor:${labelSide<0?'end':'start'}" class="hero-pie-percent hero-pie-percent-outside">${slice.percent}%</text>`:`<text x="${(cx+rx*.79*Math.cos(slice.mid)).toFixed(2)}" y="${(cy+ry*.79*Math.sin(slice.mid)).toFixed(2)}" fill="${slice.index===0?'#452918':'#FFF5DE'}" class="hero-pie-percent">${slice.percent}%</text>`;
      return `<a class="hero-pie-slice" href="${this.pageFiles[slice.name]}" data-pie-region="${slice.name}" data-pie-count="${slice.count}" data-pie-share="${slice.percent}" aria-label="${slice.label}，${slice.count}条，占${slice.percent}%，进入省区地图" style="--pie-hover-x:${(Math.cos(slice.mid)*5).toFixed(2)}px;--pie-hover-y:${(Math.sin(slice.mid)*2-4).toFixed(2)}px"><path d="${radial(start,innerStart)} ${radial(end,innerEnd)}" fill="${tint(slice.color,-.5)}"/>${side}${innerWall}<path class="hero-pie-top" d="${top}" fill="url(#hero-pie-top-${slice.index})" stroke="${tint(slice.color,.48)}" stroke-width="1.1" stroke-linejoin="round"/>${label}</a>`;
    }).join('');
    document.getElementById('heroRegionPie').innerHTML=`<svg viewBox="0 0 360 250" role="group" aria-label="四省区遗址记录占比立体环形图，共${total}条记录"><defs>${definitions}<filter id="hero-pie-shadow" x="-30%" y="-100%" width="160%" height="300%"><feGaussianBlur stdDeviation="6"/></filter></defs><ellipse cx="180" cy="218" rx="137" ry="11" fill="#120A0B" opacity=".42" filter="url(#hero-pie-shadow)"/><ellipse cx="180" cy="134" rx="76" ry="39.5" fill="#2A1C20"/>${sectors}<ellipse cx="180" cy="118" rx="75.5" ry="39" fill="none" stroke="#EAD5AE" stroke-opacity=".2" stroke-width="1" pointer-events="none"/><g class="hero-pie-center" aria-hidden="true"><text x="180" y="118" class="hero-pie-center-count">${total}</text><text x="180" y="140" class="hero-pie-center-caption">条台账记录</text></g></svg>`;
    document.getElementById('heroRegionCounts').innerHTML=slices.map(slice=>`<a href="${this.pageFiles[slice.name]}" data-pie-region="${slice.name}" data-pie-count="${slice.count}" data-pie-share="${slice.percent}" style="--pie-color:${slice.color};--pie-share:${slice.percent}%" aria-label="${slice.label}，${slice.count}条，占${slice.percent}%，进入省区地图"><i aria-hidden="true"></i><span class="hero-pie-name">${slice.label}</span><strong>${slice.count}<small>条</small></strong><span class="hero-pie-share">${slice.percent}%</span></a>`).join('');
    const caption=document.getElementById('heroPieCaption');
    const highlight=region=>{
      document.querySelectorAll('.hero-data [data-pie-region]').forEach(element=>element.classList.toggle('is-active',element.dataset.pieRegion===region));
      const slice=slices.find(item=>item.name===region);
      caption.textContent=slice?`${slice.label} · ${slice.count} 条 · ${slice.percent}%`:'点击扇区，进入省区地图';
    };
    document.querySelectorAll('.hero-data [data-pie-region]').forEach(element=>{
      element.addEventListener('pointerenter',()=>highlight(element.dataset.pieRegion));
      element.addEventListener('pointerleave',()=>highlight(''));
      element.addEventListener('focus',()=>highlight(element.dataset.pieRegion));
      element.addEventListener('blur',()=>highlight(''));
    });
  }
  bindDialogs() {
    document.querySelectorAll('[data-open-search]').forEach(button=>button.onclick=()=>this.openSearch());
    document.querySelectorAll('[data-open-about]').forEach(button=>button.onclick=()=>document.getElementById('museumAboutDialog').showModal());
    document.querySelectorAll('[data-close-dialog]').forEach(button=>button.onclick=()=>button.closest('dialog').close());
    document.querySelectorAll('dialog').forEach(dialog=>dialog.addEventListener('click',event=>{if(event.target===dialog){const bounds=dialog.getBoundingClientRect();if(event.clientX<bounds.left||event.clientX>bounds.right||event.clientY<bounds.top||event.clientY>bounds.bottom)dialog.close();}}));
    document.addEventListener('keydown',event=>{
      if(event.key==='Escape')document.getElementById('mapHoverCard').hidden=true;
      if(event.key==='/'&&!['INPUT','SELECT','TEXTAREA'].includes(document.activeElement.tagName)){event.preventDefault();this.openSearch();}
    });
  }
  bindNavigation() {
    const menu=document.querySelector('.mobile-menu');
    menu.onclick=()=>{const open=document.querySelector('.museum-nav').classList.toggle('open');menu.setAttribute('aria-expanded',String(open));};
    document.querySelectorAll('.museum-nav a').forEach(link=>link.onclick=()=>{document.querySelector('.museum-nav').classList.remove('open');menu.setAttribute('aria-expanded','false');});

  }
  bindSearch() {
    ['archiveSearchInput','archiveRegionFilter','archiveSourceFilter'].forEach(id=>document.getElementById(id).addEventListener(id==='archiveSearchInput'?'input':'change',()=>{this.searchPage=0;this.renderSearch();}));
    document.getElementById('searchPrev').onclick=()=>{this.searchPage--;this.renderSearch();};
    document.getElementById('searchNext').onclick=()=>{this.searchPage++;this.renderSearch();};
  }
  openSearch(query='',province='') {
    document.getElementById('archiveSearchInput').value=query;
    document.getElementById('archiveRegionFilter').value=province;
    document.getElementById('archiveSourceFilter').value='';this.searchPage=0;this.renderSearch();
    const dialog=document.getElementById('archiveSearchDialog');if(!dialog.open)dialog.showModal();
    setTimeout(()=>document.getElementById('archiveSearchInput').focus(),50);
  }
  renderSearch() {
    const query=document.getElementById('archiveSearchInput').value.trim().toLowerCase();
    const province=document.getElementById('archiveRegionFilter').value;
    const source=document.getElementById('archiveSourceFilter').value;
    const records=ATLAS.records.filter(record=>(!province||record.province===province)&&(source===''||String(record.source)===source)&&(!query||[record.name,record.region,record.address,record.background].join(' ').toLowerCase().includes(query)));
    const pages=Math.max(1,Math.ceil(records.length/20));
    this.searchPage=Math.max(0,Math.min(this.searchPage,pages-1));
    document.getElementById('archiveSearchCount').textContent=records.length+' 条记录';
    document.getElementById('archiveSearchResults').innerHTML=records.length?records.slice(this.searchPage*20,this.searchPage*20+20).map(record=>`<a class="search-result" href="${this.detailUrl(record)}"><div><h3>${this.escape(record.name)}</h3><p>${this.escape(record.region)} · ${this.escape(record.kind)} · ${this.escape(record.sourceLabel || '终稿台账')}</p></div><span>查看档案 ↗</span></a>`).join(''):'<p class="search-empty">没有找到匹配记录，请调整关键词或筛选条件。</p>';
    document.getElementById('searchPage').textContent=`${this.searchPage+1} / ${pages} 页`;
    document.getElementById('searchPrev').disabled=this.searchPage===0;
    document.getElementById('searchNext').disabled=this.searchPage===pages-1;
    document.getElementById('archiveSearchResults').scrollTop=0;
  }
  hover(place,screen) {
    clearTimeout(this.hoverTimer);
    const card=document.getElementById('mapHoverCard');
    const routes=MUSEUM.routes.filter(route=>route.stops.includes(place.key));
    const image=place.image&&MUSEUM.assets[place.image];
    card.innerHTML=(image?`<img class="hover-image" src="${image}" alt="${this.escape(place.name)}实景">`:'')+`<div class="hover-body"><span class="hover-meta">${this.escape(place.region)} · ${this.escape(place.kind)}</span><h3>${this.escape(place.name)}</h3><p>${this.escape(place.background.slice(0,100))}</p><div class="hover-badges">${place.vr?'<span>馆方VR云展</span>':''}<span>${routes.length} 条关联研学建议</span></div><a class="hover-open" href="${this.detailUrl(place)}">进入遗址详情 ↗</a></div>`;
    const stage=document.querySelector('.hero-map-stage');
    const hero=document.querySelector('.museum-hero');
    const left=stage.offsetLeft+screen.x+20;
    const top=stage.offsetTop+screen.y-90;
    card.style.left=Math.max(10,Math.min(left,hero.clientWidth-310))+'px';
    card.style.top=Math.max(145,Math.min(top,hero.clientHeight-390))+'px';
    card.hidden=false;
  }
  hideHover() {this.hoverTimer=setTimeout(()=>document.getElementById('mapHoverCard').hidden=true,230);}
  select(place) {window.location.href=this.detailUrl(place);}
  focus(region) {
    document.querySelectorAll('[data-focus-region]').forEach(button=>button.classList.toggle('active',button.dataset.focusRegion===region));
    const text=region==='内蒙古'?'蒙东范围 · 呼伦贝尔、兴安盟、通辽、赤峰':region==='中国全景'?'点击省区，展开东北抗联记忆':region+' · 点击金色标记阅读遗址';
    document.getElementById('focusCaption').textContent=text;
  }
  playRoute(id) {
    const route=MUSEUM.routes.find(route=>route.id===id);
    if(!this.map){this.toast('当前设备可通过路线卡片阅读途经遗址。');return;}
    if(this.map.timeline?.progress()<1)this.map.timeline.progress(1).pause();
    document.getElementById('home').scrollIntoView({behavior:this.map.reduced?'auto':'smooth'});
    document.querySelectorAll('[data-route]').forEach(button=>{const active=button.dataset.route===id;button.classList.toggle('active',active);button.querySelector('span').textContent=active?'重新演绎路线':'在地图上演绎路线';});
    this.map.route(route,true);this.map.focusRoute(route);
    this.toast(route.name+' · 研学建议连线');
  }
  animateStats() {
    const observer=new IntersectionObserver(entries=>entries.forEach(entry=>{
      if(!entry.isIntersecting)return;
      const element=entry.target;
      if(element.dataset.count){const count={value:0};gsap.to(count,{value:Number(element.dataset.count),duration:matchMedia('(prefers-reduced-motion: reduce)').matches?0:1.6,ease:'power2.out',onUpdate:()=>element.textContent=Math.round(count.value)});}
      else gsap.to(element,{scaleX:1,duration:1.4,ease:'power3.out'});
      observer.unobserve(element);
    }),{threshold:.2});
    document.querySelectorAll('[data-count],.chart-fill').forEach(element=>observer.observe(element));
  }
};

/* The homepage exhibit panel owns its layout and interaction; the map is never resized. */
(() => {
  const clamp=(value,min,max)=>Math.max(min,Math.min(max,value));
  const escape=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const palette={
    '黑龙江':{high:'#F0D594',main:'#D6AF68',side:'#896334'},
    '吉林':{high:'#D78372',main:'#B95C50',side:'#74332E'},
    '辽宁':{high:'#91C8BA',main:'#63A99D',side:'#37665F'},
    '内蒙古':{high:'#C4B3D9',main:'#A18BB9',side:'#635275'}
  };
  const tint=(hex,factor)=>'#'+[1,3,5].map(i=>Math.round(parseInt(hex.slice(i,i+2),16)*factor).toString(16).padStart(2,'0')).join('');
  const lightText=hex=>[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)).reduce((sum,v,i)=>sum+v*[.299,.587,.114][i],0)<170;

  window.HeritageStatisticsPanel=class HeritageStatisticsPanel {
    constructor(anchor,entries,pageFiles) {
      anchor.heritageStatistics?.destroy();
      this.anchor=anchor;anchor.heritageStatistics=this;
      this.total=entries.reduce((sum,[,value])=>sum+Number(value),0);
      this.regions=entries.map(([name,count],index)=>({name,count:Number(count),label:name==='内蒙古'?'内蒙古东部':name,index,share:this.total?Number(count)/this.total:0,colors:palette[name]||palette['内蒙古'],href:pageFiles[name]}));
      this.byName=new Map(this.regions.map(r=>[r.name,r]));
      this.state={expanded:false,pointerInside:false,hoveredRegion:null,focusedRegion:null,keyboard:false,dismissed:false};
      this.abort=new AbortController();this.signal=this.abort.signal;
      this.reduced=matchMedia('(prefers-reduced-motion: reduce)');
      this.fine=matchMedia('(hover: hover) and (pointer: fine)');
      this.geometry={cx:200,cy:144,radius:164,ratio:.59,elevation:44,thickness:.14};
      this.anchor.classList.add('heritage-stats-anchor');
      this.anchor.innerHTML=`<section class="heritage-stats" data-state="collapsed" aria-labelledby="heritageStatsTitle">
        <span class="stats-corners" aria-hidden="true"><i></i><i></i><i></i><i></i></span>
        <header class="stats-heading"><div><p class="stats-eyebrow">地域分布 · 红色记忆</p><h2 id="heritageStatsTitle">抗联遗址与纪念设施</h2></div><button class="stats-toggle" type="button" aria-expanded="false" aria-controls="heritageStatsBody" aria-label="展开数据统计面板"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 4H4v4m12-4h4v4M4 16v4h4m12-4v4h-4"/></svg><span>展开</span></button></header>
        <div class="stats-body" id="heritageStatsBody"><figure class="stats-figure"><div class="stats-canvas" id="heroRegionPie"></div><figcaption class="stats-caption" id="heroPieCaption">悬停查看区域，点击进入省区地图</figcaption></figure><div class="stats-ranking" id="heroRegionCounts" aria-label="四省区记录数量与占比"></div></div>
        <footer class="stats-footer"><span class="stats-hint">悬停展开 · 点击进入地图</span><button class="stats-about" type="button" data-open-about>数据口径</button></footer>
      </section>`;
      this.panel=anchor.querySelector('.heritage-stats');this.canvas=anchor.querySelector('.stats-canvas');
      this.toggle=anchor.querySelector('.stats-toggle');this.hint=anchor.querySelector('.stats-hint');
      this.buildChart();this.bind();this.layout();
      this.observer=new ResizeObserver(()=>this.resizeChart());this.observer.observe(this.canvas);
      this.layoutObserver=new ResizeObserver(()=>this.scheduleLayout());
      for(const selector of ['.museum-header','.museum-hero','.map-bottom-tools','.hero-bottom']){const el=document.querySelector(selector);if(el)this.layoutObserver.observe(el);}
      this.resizeChart();
    }

    buildChart() {
      const {cx,cy,radius:r,ratio,elevation,thickness}=this.geometry;
      const sy=Math.sin(elevation*Math.PI/180),ry=r*sy,inner=r*ratio,innerY=inner*sy,depth=r*thickness*Math.cos(elevation*Math.PI/180);
      this.geometry={...this.geometry,sy,ry,inner,innerY,depth};
      const at=(angle,rad=r)=>[cx+rad*Math.cos(angle),cy+rad*sy*Math.sin(angle)];
      const pair=p=>p.map(n=>n.toFixed(3)).join(',');
      const ring=(start,end,outer,inside)=>`M${pair(at(start,outer))} A${outer},${outer*sy} 0 ${end-start>Math.PI?1:0} 1 ${pair(at(end,outer))} L${pair(at(end,inside))} A${inside},${inside*sy} 0 ${end-start>Math.PI?1:0} 0 ${pair(at(start,inside))} Z`;
      const wall=(start,end,rad)=>{const a=at(start,rad),b=at(end,rad);return `M${pair(a)} A${rad},${rad*sy} 0 0 1 ${pair(b)} L${pair([b[0],b[1]+depth])} A${rad},${rad*sy} 0 0 0 ${pair([a[0],a[1]+depth])} Z`;};
      const face=angle=>{const a=at(angle),b=at(angle,inner);return `M${pair(a)} L${pair(b)} L${pair([b[0],b[1]+depth])} L${pair([a[0],a[1]+depth])} Z`;};
      let angle=-Math.PI/2;
      this.regions.forEach(region=>{region.start=angle;angle+=region.share*Math.PI*2;region.end=angle;region.mid=(region.start+region.end)/2;});
      const definitions=this.regions.map(({index,colors:c})=>`<linearGradient id="stats-top-${index}" gradientUnits="userSpaceOnUse" x1="${cx-r}" y1="${cy-ry}" x2="${cx+r}" y2="${cy+ry}"><stop stop-color="${c.high}"/><stop offset=".44" stop-color="${c.main}"/><stop offset="1" stop-color="${tint(c.main,.91)}"/></linearGradient><linearGradient id="stats-side-${index}" x1="0" y1="0" x2=".25" y2="1"><stop stop-color="${c.main}"/><stop offset=".25" stop-color="${c.side}"/><stop offset="1" stop-color="${tint(c.side,.74)}"/></linearGradient><linearGradient id="stats-bevel-${index}" gradientUnits="userSpaceOnUse" x1="${cx-r}" y1="${cy-ry}" x2="${cx+r}" y2="${cy+ry}"><stop stop-color="${c.high}" stop-opacity=".9"/><stop offset=".5" stop-color="${c.high}" stop-opacity=".35"/><stop offset="1" stop-color="${c.main}" stop-opacity=".1"/></linearGradient>`).join('');
      const sectors=[...this.regions].filter(d=>d.count>0).sort((a,b)=>Math.sin(a.mid)-Math.sin(b.mid)).map(d=>{
        const gap=Math.min(Math.PI/180,(d.end-d.start)/4),start=d.start+gap/2,end=d.end-gap/2,c=d.colors;
        let outerWall='',innerWall='';
        for(let turn=-1;turn<=1;turn++){
          const a=Math.max(start,Math.PI*2*turn),b=Math.min(end,Math.PI+Math.PI*2*turn);
          if(b>a)outerWall+=`<path class="stats-outer-wall" d="${wall(a,b,r)}" fill="url(#stats-side-${d.index})"/>`;
          const ia=Math.max(start,Math.PI+Math.PI*2*turn),ib=Math.min(end,Math.PI*2+Math.PI*2*turn);
          if(ib>ia)innerWall+=`<path class="stats-inner-wall" d="${wall(ia,ib,inner)}" fill="${tint(c.side,.72)}"/>`;
        }
        const small=d.share<.08,side=Math.cos(d.mid)<0?-1:1,y=Math.sin(d.mid)<0?cy-ry-18:cy+ry+depth+16,elbow=cx+side*42,endX=elbow+side*30;
        const percentage=(d.share*100).toFixed(1)+'%';
        const label=small?`<path class="stats-leader" d="M${pair(at(d.mid,r*.94))} L${elbow},${y.toFixed(3)} H${endX}" stroke="${c.high}"/><text class="stats-percent stats-percent-outside" x="${endX+side*5}" y="${y.toFixed(3)}" style="text-anchor:${side<0?'end':'start'}" fill="${c.high}">${percentage}</text>`:`<text class="stats-percent" x="${at(d.mid,(r+inner)/2)[0].toFixed(3)}" y="${at(d.mid,(r+inner)/2)[1].toFixed(3)}" fill="${lightText(c.main)?'#FFF3DF':'#382B1B'}">${percentage}</text>`;
        return `<a class="stats-sector" href="${escape(d.href)}" data-stats-region="${escape(d.name)}" aria-label="${escape(d.label)}，${d.count}条，占${percentage}，进入省区地图" style="--stats-direction-x:${Math.cos(d.mid).toFixed(5)};--stats-direction-y:${Math.sin(d.mid).toFixed(5)}"><path d="${face(start)} ${face(end)}" fill="${c.side}"/>${outerWall}${innerWall}<path class="stats-top" d="${ring(start,end,r,inner)}" fill="url(#stats-top-${d.index})" stroke="${c.high}" stroke-opacity=".64" stroke-width=".7"/><path class="stats-bevel" d="${ring(start,end,r,r-2.1)}" fill="url(#stats-bevel-${d.index})"/><path class="stats-inner-bevel" d="${ring(start,end,inner+1.8,inner)}" fill="${c.side}" opacity=".42"/>${label}</a>`;
      }).join('');
      this.canvas.innerHTML=`<svg class="stats-svg" viewBox="0 0 400 320" role="group" aria-label="四省区遗址与纪念设施占比，共${this.total}条记录" data-elevation="${elevation}" data-inner-ratio="${ratio}" data-thickness-ratio="${thickness}"><defs>${definitions}<filter id="stats-contact-shadow" x="-30%" y="-120%" width="160%" height="340%"><feGaussianBlur stdDeviation="7"/></filter><radialGradient id="stats-hole"><stop stop-color="#302027"/><stop offset="1" stop-color="#20151C"/></radialGradient></defs><ellipse class="stats-contact-shadow" cx="200" cy="${(cy+ry+depth+10).toFixed(3)}" rx="147" ry="11" fill="#160E15" filter="url(#stats-contact-shadow)"/><ellipse cx="200" cy="${cy+depth}" rx="${inner}" ry="${innerY}" fill="url(#stats-hole)"/>${sectors}</svg><div class="stats-center" aria-live="polite" aria-atomic="true"><strong class="stats-center-number">${this.total}</strong><span class="stats-center-region">抗联遗址与纪念设施</span><span class="stats-center-note">条台账记录</span></div>`;
      this.anchor.querySelector('.stats-ranking').innerHTML=this.regions.map(d=>`<a class="stats-row" href="${escape(d.href)}" data-stats-region="${escape(d.name)}" style="--stats-color:${d.colors.main};--stats-share:${(d.share*100).toFixed(6)}%" aria-label="${escape(d.label)}，${d.count}条，占${(d.share*100).toFixed(1)}%，进入省区地图"><i aria-hidden="true"></i><span class="stats-row-name">${escape(d.label)}</span><strong>${d.count}<small>条</small></strong><span class="stats-row-share">${(d.share*100).toFixed(1)}%</span><span class="stats-track" aria-hidden="true"><span></span></span></a>`).join('');
      this.center=this.canvas.querySelector('.stats-center');this.number=this.center.querySelector('strong');this.regionText=this.center.querySelector('.stats-center-region');this.note=this.center.querySelector('.stats-center-note');
    }

    bind() {
      const on=(el,type,fn,options={})=>el.addEventListener(type,fn,{...options,signal:this.signal});
      on(this.panel,'pointerenter',event=>{
        this.state.pointerInside=true;clearTimeout(this.closeTimer);
        if(event.pointerType==='touch'||!this.fine.matches||this.state.dismissed)return;
        clearTimeout(this.openTimer);this.openTimer=setTimeout(()=>this.setExpanded(true),this.reduced.matches?0:120);
      });
      on(this.panel,'pointerleave',event=>{
        if(this.panel.contains(event.relatedTarget))return;
        if(event.pointerType==='touch'||!this.fine.matches){this.state.pointerInside=false;return;}
        this.state.pointerInside=false;this.state.dismissed=false;this.state.hoveredRegion=null;this.renderSelection();clearTimeout(this.openTimer);
        if(!(this.state.keyboard&&this.panel.contains(document.activeElement)))this.closeTimer=setTimeout(()=>this.setExpanded(false),this.reduced.matches?0:250);
      });
      on(this.panel,'pointerover',event=>{if(event.pointerType==='touch')return;const target=event.target.closest('[data-stats-region]');if(target)this.setRegion('hoveredRegion',target.dataset.statsRegion);});
      on(this.panel,'pointerout',event=>{if(event.pointerType==='touch')return;const from=event.target.closest('[data-stats-region]'),to=event.relatedTarget?.closest?.('[data-stats-region]');if(from&&from!==to)this.setRegion('hoveredRegion',to?.dataset.statsRegion||null);});
      on(document,'pointerdown',event=>{
        this.state.keyboard=false;this.lastPointer=event.pointerType;
        if(this.state.expanded&&!this.panel.contains(event.target)){this.state.pointerInside=false;this.state.dismissed=true;this.setExpanded(false);}
      },{capture:true});
      on(document,'keydown',event=>{
        if(event.key==='Tab')this.state.keyboard=true;
        if(event.key==='Escape'&&this.state.expanded){event.preventDefault();this.state.dismissed=true;this.state.hoveredRegion=null;this.state.focusedRegion=null;this.setExpanded(false);this.toggle.focus({preventScroll:true});}
      });
      on(this.panel,'focusin',event=>{
        clearTimeout(this.closeTimer);const region=event.target.closest('[data-stats-region]');this.state.focusedRegion=region?.dataset.statsRegion||null;
        if(event.target.matches(':focus-visible'))this.state.keyboard=true;
        if(this.state.keyboard&&!this.state.dismissed)this.setExpanded(true);
        this.renderSelection();
      });
      on(this.panel,'focusout',event=>{
        if(!this.panel.contains(event.relatedTarget)){this.state.focusedRegion=null;this.state.dismissed=false;if(!this.state.pointerInside)this.closeTimer=setTimeout(()=>this.setExpanded(false),250);}
        this.renderSelection();
      });
      on(this.panel,'click',event=>{
        const touch=this.lastPointer==='touch'||!this.fine.matches;
        if(touch&&!this.state.expanded){event.preventDefault();event.stopPropagation();this.state.dismissed=false;this.state.hoveredRegion=null;this.state.focusedRegion=null;this.setExpanded(true);return;}
        if(touch&&!event.target.closest('a,button')){event.preventDefault();this.state.dismissed=true;this.setExpanded(false);}
      },{capture:true});
      on(this.toggle,'click',()=>{this.state.dismissed=this.state.expanded;this.setExpanded(!this.state.expanded);});
      on(this.panel.querySelector('.stats-about'),'click',()=>{this.state.dismissed=true;this.setExpanded(false);});
      on(this.panel,'wheel',event=>{if(this.state.expanded&&!event.ctrlKey)event.preventDefault();},{passive:false});
      on(this.panel,'touchmove',event=>{if(this.state.expanded)event.preventDefault();},{passive:false});
      on(window,'resize',()=>this.scheduleLayout());
      on(window,'scroll',()=>this.scheduleLayout(),{passive:true});
      on(this.fine,'change',()=>{this.setExpanded(false,{instant:true});this.scheduleLayout();});
      on(this.reduced,'change',()=>{this.centerAnimation?.cancel();this.clearReflow();clearTimeout(this.motionTimer);this.panel.classList.remove('is-animating','is-mobile-closing');this.scheduleLayout();this.resizeChart();});
      on(window,'pagehide',event=>{this.setExpanded(false,{instant:true});if(!event.persisted)this.destroy();});
      on(window,'pageshow',()=>this.scheduleLayout());
    }

    setRegion(key,name) {if(this.state[key]!==name){this.state[key]=name;this.renderSelection();}}

    renderSelection() {
      const name=this.state.expanded?(this.state.hoveredRegion||this.state.focusedRegion):null;
      const region=this.byName.get(name);const current=region?.name||null;
      this.panel.classList.toggle('has-selection',Boolean(region));
      this.panel.querySelectorAll('[data-stats-region]').forEach(el=>el.classList.toggle('is-active',el.dataset.statsRegion===current));
      if(this.displayedRegion===current){this.updateCenterCopy(region);return;}
      this.displayedRegion=current;
      this.updateCenterCopy(region);
      this.anchor.querySelector('.stats-caption').textContent=region?`${region.label} · ${region.count}条 · ${(region.share*100).toFixed(1)}%`:'悬停查看区域，点击进入省区地图';
      this.centerAnimation?.cancel();
      if(!this.reduced.matches)this.centerAnimation=this.center.animate([{opacity:.55,transform:'translateY(3px)'},{opacity:1,transform:'translateY(0)'}],{duration:180,easing:'cubic-bezier(.22,1,.36,1)'});
    }

    updateCenterCopy(region=this.byName.get(this.displayedRegion)) {
      const compact=this.panel.classList.contains('is-chart-compact'),tinyCollapsed=this.panel.classList.contains('is-chart-tiny')&&!this.state.expanded;
      const number=String(region?.count??this.total),label=region?.label||'抗联遗址与纪念设施',note=region?(compact?`${(region.share*100).toFixed(1)}%`:`占全部记录的${(region.share*100).toFixed(1)}%`):'条台账记录';
      if(this.number.textContent!==number)this.number.textContent=number;
      if(this.regionText.textContent!==label)this.regionText.textContent=label;
      if(this.note.textContent!==note)this.note.textContent=note;
      this.note.hidden=compact&&!region&&!tinyCollapsed;
      const accessible=region?`${region.label}，${region.count}条，占全部记录的${(region.share*100).toFixed(1)}%`:`${this.total}条抗联遗址与纪念设施台账记录`;
      if(this.center.getAttribute('aria-label')!==accessible)this.center.setAttribute('aria-label',accessible);
    }

    setExpanded(expanded,{instant=false}={}) {
      if(this.destroyed)return;
      clearTimeout(this.openTimer);clearTimeout(this.closeTimer);
      if(this.state.expanded===expanded){this.renderSelection();return;}
      const reflow=!instant&&!this.reduced.matches&&this.panel.classList.contains('is-mobile')?this.captureReflow():null;
      this.clearReflow();
      this.state.expanded=expanded;
      if(expanded)this.state.dismissed=false;
      clearTimeout(this.motionTimer);
      const duration=instant||this.reduced.matches?0:(expanded?460:380);
      this.panel.style.setProperty('--stats-duration',duration+'ms');
      this.panel.classList.toggle('is-animating',duration>0);
      this.panel.classList.toggle('is-mobile-closing',Boolean(reflow&&!expanded&&duration));
      this.panel.classList.toggle('is-expanded',expanded);
      this.anchor.classList.toggle('is-stats-expanded',expanded);
      this.panel.dataset.state=expanded?'expanded':'collapsed';
      this.toggle.setAttribute('aria-expanded',String(expanded));this.toggle.setAttribute('aria-label',expanded?'收起数据统计面板':'展开数据统计面板');this.toggle.querySelector('span').textContent=expanded?'收起':'展开';
      this.layout();this.renderSelection();
      if(reflow&&duration)this.animateReflow(reflow,expanded,duration);
      this.motionTimer=setTimeout(()=>{this.panel.classList.remove('is-animating','is-mobile-closing');this.resizeChart();},duration+35);
    }

    captureReflow() {
      const body=this.panel.querySelector('.stats-body').getBoundingClientRect();
      return ['.stats-figure','.stats-ranking'].map(selector=>{const el=this.panel.querySelector(selector),r=el.getBoundingClientRect();return {selector,left:r.left-body.left,top:r.top-body.top,width:r.width,height:r.height};});
    }

    clearReflow() {
      clearTimeout(this.reflowTimer);this.reflowAnimations?.forEach(animation=>animation.cancel());this.reflowAnimations=[];
      this.panel.querySelector('.stats-body').classList.remove('is-reflowing');
      for(const selector of ['.stats-figure','.stats-ranking']){const el=this.panel.querySelector(selector);for(const key of ['left','top','width','height'])el.style.removeProperty(key);}
    }

    animateReflow(before,expanded,duration) {
      const clone=this.panel.cloneNode(true);
      clone.classList.remove('is-animating','is-mobile-closing');clone.setAttribute('aria-hidden','true');clone.inert=true;
      clone.querySelectorAll('[id]').forEach(el=>el.removeAttribute('id'));
      clone.style.cssText+=';visibility:hidden!important;pointer-events:none!important;transition:none!important;top:0!important;';
      this.anchor.append(clone);
      const body=clone.querySelector('.stats-body').getBoundingClientRect();
      const after=before.map(({selector})=>{const r=clone.querySelector(selector).getBoundingClientRect();return {left:r.left-body.left,top:r.top-body.top,width:r.width,height:r.height};});
      clone.remove();
      this.panel.querySelector('.stats-body').classList.add('is-reflowing');
      this.reflowAnimations=[];
      before.forEach((from,index)=>{
        const el=this.panel.querySelector(from.selector),to=after[index];
        for(const key of ['left','top','width','height'])el.style.setProperty(key,from[key]+'px');
        const animate=(keys,delay,time)=>{const first={},last={};for(const key of keys){first[key]=from[key]+'px';last[key]=to[key]+'px';}this.reflowAnimations.push(el.animate([first,last],{delay,duration:time,easing:'cubic-bezier(.22,1,.36,1)',fill:'both'}));};
        if(index===0)animate(['left','top','width','height'],expanded?120:0,expanded?duration-120:180);
        else {animate(['top'],expanded?0:160,220);animate(['left','width'],expanded?80:0,expanded?duration-80:160);animate(['height'],0,duration);}
      });
      this.reflowTimer=setTimeout(()=>{this.clearReflow();this.resizeChart();},duration+25);
    }

    scheduleLayout() {if(!this.layoutFrame&&!this.destroyed)this.layoutFrame=requestAnimationFrame(()=>{this.layoutFrame=null;this.layout();});}

    layout() {
      if(this.destroyed)return;
      const w=document.documentElement.clientWidth,h=innerHeight,mobile=w<=700;
      const hero=document.querySelector('.museum-hero').getBoundingClientRect();
      const header=document.querySelector('.museum-header').getBoundingClientRect();
      const right=w*(mobile?.05:.02),collapsedWidth=mobile?w-right*2:clamp(w*.20,264,430),expandedWidth=mobile?collapsedWidth:clamp(w*.285,360,620);
      const safeTop=Math.max(12,Math.min(h-100,header.bottom+12));
      const blockers=['.map-bottom-tools','.hero-bottom'].map(s=>document.querySelector(s).getBoundingClientRect()).filter(r=>r.bottom>safeTop&&r.top<h-12&&r.right>w-right-expandedWidth&&r.left<w-right).sort((a,b)=>a.top-b.top);
      let intervals=[],start=safeTop;
      for(const r of blockers){if(r.top-14>start)intervals.push([start,r.top-14]);start=Math.max(start,r.bottom+12);}
      if(h-16>start)intervals.push([start,h-16]);
      if(!intervals.length)intervals=[[safeTop,h-16]];
      const safe=intervals.sort((a,b)=>(b[1]-b[0])-(a[1]-a[0]))[0],available=Math.max(1,safe[1]-safe[0]);
      let collapsedHeight,collapsedTop;
      if(mobile){
        const picker=document.querySelector('.hero-region-picker').getBoundingClientRect(),footer=document.querySelector('.hero-bottom').getBoundingClientRect();
        collapsedTop=Math.max(hero.top+665,picker.bottom+12);
        collapsedHeight=Math.min(clamp(h*.28,200,260),Math.max(190,footer.top-collapsedTop-14));
      }else{
        collapsedHeight=Math.min(Math.max(340,h*.56),available);
        collapsedTop=clamp(h*.22,safe[0],Math.max(safe[0],safe[1]-collapsedHeight));
      }
      const expandedHeight=Math.min(h*.705,available),expandedTop=clamp(collapsedTop+(collapsedHeight-expandedHeight)/2,safe[0],Math.max(safe[0],safe[1]-expandedHeight));
      const expanded=this.state.expanded,width=expanded?expandedWidth:collapsedWidth,height=expanded?expandedHeight:collapsedHeight,top=expanded?expandedTop:collapsedTop;
      this.panel.classList.toggle('is-mobile',mobile);this.panel.classList.toggle('is-short',height<560);this.panel.classList.toggle('is-landscape-panel',height<400&&width>460);
      this.anchor.style.setProperty('--stats-anchor-top',(collapsedTop-hero.top)+'px');this.anchor.style.setProperty('--stats-collapsed-width',collapsedWidth+'px');this.anchor.style.setProperty('--stats-collapsed-height',collapsedHeight+'px');
      for(const [key,value]of Object.entries({right,top,width,height}))this.panel.style.setProperty('--stats-'+key,value+'px');
      const hint=expanded?'点击扇区进入省区地图':(mobile||!this.fine.matches?'点击面板展开':'悬停展开 · 点击进入地图');
      if(this.hint.textContent!==hint)this.hint.textContent=hint;
    }

    resizeChart() {
      if(this.destroyed)return;
      const rect=this.canvas.getBoundingClientRect(),s=Math.min(rect.width/400,rect.height/320);
      if(!(s>0))return;
      const {cx,cy,inner,innerY,depth}=this.geometry,x=(rect.width-400*s)/2+cx*s,y=(rect.height-320*s)/2+(cy+depth*.36)*s,centerH=innerY*2*s*.88;
      const values={'--stats-chart-scale':s.toFixed(6),'--stats-center-x':x.toFixed(3)+'px','--stats-center-y':y.toFixed(3)+'px','--stats-center-width':(inner*2*s*.92).toFixed(3)+'px','--stats-center-limit':Math.max(24,centerH*.56).toFixed(3)+'px'};
      for(const [key,value]of Object.entries(values))if(this.panel.style.getPropertyValue(key)!==value)this.panel.style.setProperty(key,value);
      this.panel.classList.toggle('is-chart-compact',centerH<88);this.panel.classList.toggle('is-chart-tiny',centerH<66);
      this.updateCenterCopy();
    }

    destroy() {
      if(this.destroyed)return;this.destroyed=true;
      clearTimeout(this.openTimer);clearTimeout(this.closeTimer);clearTimeout(this.motionTimer);clearTimeout(this.reflowTimer);cancelAnimationFrame(this.layoutFrame);
      this.reflowAnimations?.forEach(animation=>animation.cancel());
      this.centerAnimation?.cancel();this.observer?.disconnect();this.layoutObserver?.disconnect();this.abort.abort();
      this.anchor.classList.remove('is-stats-expanded');
      if(this.anchor.heritageStatistics===this)delete this.anchor.heritageStatistics;
    }
  };
})();

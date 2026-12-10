(function(){
  var activeView;
  var activeTheme;
  try{
    var requestedParams=new URL(window.location.href).searchParams;
    var requestedView=requestedParams.get('view');
    var requestedTheme=requestedParams.get('theme');
    if(requestedView==='simple'||requestedView==='detailed')activeView=requestedView;
    if(requestedTheme==='dark'||requestedTheme==='light')activeTheme=requestedTheme;
  }catch(e){}
  if(!activeTheme&&(document.documentElement.dataset.theme==='dark'||document.documentElement.dataset.theme==='light'))activeTheme=document.documentElement.dataset.theme;
  if(!activeTheme)activeTheme='dark';

  var prefersReducedMotion=window.matchMedia&&window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  function typeText(element,indicatorTarget){
    if(!element||prefersReducedMotion)return;
    var message=element.textContent;
    if(!message)return;
    var indicator=indicatorTarget||element;
    var character=0;
    indicator.classList.add('is-typing-indicator');
    element.textContent='';
    window.setTimeout(function(){
      indicator.classList.remove('is-typing-indicator');
      indicator.classList.add('is-typing');
      var typingTimer=window.setInterval(function(){
        element.textContent+=message.charAt(character);
        character+=1;
        if(character>=message.length){
          window.clearInterval(typingTimer);
          indicator.classList.remove('is-typing');
        }
      },28);
    },800);
  }
  typeText(document.querySelector('#sales-view [data-typing-effect]'));
  var welcomeText=document.querySelector('#playground-transcript .playground-message:first-child [data-typing-effect]');
  typeText(welcomeText,welcomeText&&welcomeText.closest('.playground-message'));

  function carryPreferencesToLink(link){
    if((!activeView&&!activeTheme)||!link||!link.href)return;
    try{
      var url=new URL(link.href,window.location.href);
      if(url.origin!==window.location.origin)return;
      var current=new URL(window.location.href);
      if(url.pathname===current.pathname&&url.search===current.search)return;
      if(activeView)url.searchParams.set('view',activeView);
      if(activeTheme)url.searchParams.set('theme',activeTheme);
      link.href=url.href;
    }catch(e){}
  }

  // Display settings are added to a link only when a visitor uses it (see the listeners
  // below), never on page load. Rewriting every link on load handed crawlers a
  // ?theme=&view= duplicate of each page to crawl.

  var toggle=document.querySelector('.theme-toggle');
  if(toggle){
    function updateTheme(){
      var dark=document.documentElement.dataset.theme==='dark';
      activeTheme=dark?'dark':'light';
      toggle.setAttribute('aria-pressed',String(dark));
      toggle.innerHTML=dark
        ?'<span aria-hidden="true">☀</span> <span>Light mode</span>'
        :'<span aria-hidden="true">☾</span> <span>Dark mode</span>';
    }
    function restoreTheme(){
      try{
        var requestedTheme=new URL(window.location.href).searchParams.get('theme');
        var savedTheme=requestedTheme==='dark'||requestedTheme==='light'?requestedTheme:DbakPrivacy.getItem('theme');
        document.documentElement.dataset.theme=savedTheme==='dark'||savedTheme==='light'?savedTheme:'dark';
      }catch(e){}
      updateTheme();
    }
    restoreTheme();
    window.addEventListener('pageshow',restoreTheme);
    window.addEventListener('popstate',restoreTheme);
    toggle.addEventListener('click',function(){
      var dark=document.documentElement.dataset.theme!=='dark';
      document.documentElement.dataset.theme=dark?'dark':'light';
      try{DbakPrivacy.setItem('theme',dark?'dark':'light');}catch(e){}
      try{
        var url=new URL(window.location.href);
        url.searchParams.set('theme',dark?'dark':'light');
        window.history.replaceState(null,'',url);
      }catch(e){}
      updateTheme();
    });
  }
  var viewToggle=document.querySelector('.view-toggle');
  if(viewToggle){
    var workLink=document.querySelector('.work-nav-link');
    var viewKey=document.documentElement.dataset.viewKey;
    var servicesPage=document.body.classList.contains('services-page');
    var lastView;
    function updateView(){
      var simple=document.documentElement.dataset.view==='simple';
      activeView=simple?'simple':'detailed';
      viewToggle.setAttribute('aria-pressed',String(simple));
      viewToggle.querySelector('span:last-child').textContent=simple?'Detailed view':'Simple view';
      viewToggle.setAttribute('aria-label',simple?'Show detailed view':'Show simple view');
      if(workLink)workLink.href=simple?'/#examples':'/#projects';
      if(servicesPage){
        if(lastView!==simple){
          document.querySelectorAll('.package-details, #corrections').forEach(function(details){details.open=!simple;});
        }
      }
      lastView=simple;
    }
    function showLinkedView(){
      var target=window.location.hash&&document.getElementById(window.location.hash.slice(1));
      if(target&&target.closest('.detailed-view'))document.documentElement.dataset.view='detailed';
      if(target&&target.closest('.sales-view'))document.documentElement.dataset.view='simple';
      updateView();
    }
    function restoreView(){
      try{
        var requestedView=new URL(window.location.href).searchParams.get('view');
        var savedView=requestedView==='simple'||requestedView==='detailed'?requestedView:DbakPrivacy.getItem(viewKey);
        if(savedView==='simple'||savedView==='detailed')document.documentElement.dataset.view=savedView;
      }catch(e){}
      showLinkedView();
    }
    restoreView();
    window.addEventListener('pageshow',restoreView);
    window.addEventListener('popstate',restoreView);
    window.addEventListener('hashchange',showLinkedView);
    viewToggle.addEventListener('click',function(){
      var simple=document.documentElement.dataset.view!=='simple';
      document.documentElement.dataset.view=simple?'simple':'detailed';
      try{DbakPrivacy.setItem(viewKey,simple?'simple':'detailed');}catch(e){}
      try{
        var url=new URL(window.location.href);
        url.searchParams.set('view',simple?'simple':'detailed');
        var target=window.location.hash&&document.getElementById(window.location.hash.slice(1));
        if(target&&((simple&&target.closest('.detailed-view'))||(!simple&&target.closest('.sales-view'))))url.hash='';
        window.history.replaceState(window.history.state,'',url);
      }catch(e){}
      updateView();
      window.scrollTo(0,0);
    });
  }
  // click covers taps, Enter and Ctrl/Shift-click; auxclick covers middle-click;
  // contextmenu covers "Open in new tab" and "Copy link".
  ['click','auxclick','contextmenu'].forEach(function(type){
    document.addEventListener(type,function(event){
      if(event.target.closest)carryPreferencesToLink(event.target.closest('a[href]'));
    });
  });
  var y=document.getElementById('year');
  if(y){y.textContent=new Date().getFullYear();}
  var usageNodes=document.querySelectorAll('[data-learn2sign-usage]');
  if(usageNodes.length&&/^(www\.)?dbak91\.co\.uk$/.test(location.hostname)){
    fetch('https://dbak91-ai-playground.azurewebsites.net/api/learn2sign/usage',{credentials:'omit',referrerPolicy:'no-referrer'})
      .then(function(response){return response.ok?response.json():{};})
      .then(function(data){
        var text=[[data.visits,'visit'],[data.sessions,'practice session']].map(function(item){
          var number=Math.floor(Number(item[0]))||0;
          return number>0?new Intl.NumberFormat('en-GB').format(number)+' '+item[1]+(number===1?'':'s'):'';
        }).filter(Boolean).join(' · ');
        if(!text)return;
        usageNodes.forEach(function(node){
          node.textContent=text;
          node.hidden=false;
        });
      }).catch(function(){});
  }
  var downloadNodes=document.querySelectorAll('[data-github-downloads]');
  if(downloadNodes.length){
    downloadNodes.forEach(function(node){
      var details=node.closest('details');
      if(details)details.querySelector('summary').appendChild(node);
    });
    var downloadsCacheKey='githubDownloadCounts';
    var downloadsCacheLifetime=15*60*1000;
    var downloadsCache;
    try{downloadsCache=JSON.parse(DbakPrivacy.getItem(downloadsCacheKey)||'null');}catch(error){}

    var allRepositories=Array.from(new Set(Array.from(downloadNodes,function(node){return node.dataset.githubDownloads;})));
    var knownTotals={};
    function updateTotalDownloads(){
      var totalNodes=document.querySelectorAll('[data-total-downloads]');
      if(!totalNodes.length)return;
      if(!allRepositories.every(function(repository){return Number.isFinite(knownTotals[repository]);}))return;
      var sum=allRepositories.reduce(function(total,repository){return total+knownTotals[repository];},0);
      var floor=Math.floor(sum/10)*10;
      totalNodes.forEach(function(totalNode){
        totalNode.querySelector('strong').textContent=floor>0?new Intl.NumberFormat('en-GB').format(floor)+'+':String(sum);
        totalNode.hidden=false;
      });
    }

    function showDownloadCount(repository,count){
      if(!Number.isFinite(count))return;
      knownTotals[repository]=count;
      updateTotalDownloads();
      document.querySelectorAll('[data-github-downloads="'+repository+'"]')
        .forEach(function(node){
          node.textContent=new Intl.NumberFormat('en-GB').format(count)+' release downloads';
          node.hidden=false;
        });
    }

    if(downloadsCache&&downloadsCache.totals){
      Object.keys(downloadsCache.totals).forEach(function(repository){
        showDownloadCount(repository,downloadsCache.totals[repository]);
      });
    }

    var downloadsCacheIsFresh=downloadsCache&&Number.isFinite(downloadsCache.updatedAt)
      && Date.now()-downloadsCache.updatedAt<downloadsCacheLifetime
      && allRepositories.every(function(repository){return Number.isFinite(downloadsCache.totals&&downloadsCache.totals[repository]);});
    if(!downloadsCacheIsFresh){
      var repositories=Array.from(new Set(Array.from(downloadNodes,function(node){return node.dataset.githubDownloads;})));
      function refreshDownloadCounts(){
        Promise.allSettled(repositories.map(function(repository){
          return fetch('https://api.github.com/repos/dbak91/'+encodeURIComponent(repository)+'/releases?per_page=100')
            .then(function(response){
              if(!response.ok)throw new Error('GitHub returned '+response.status);
              return response.json();
            })
            .then(function(releases){
              var total=releases.reduce(function(releaseTotal,release){
                return releaseTotal+(release.assets||[]).reduce(function(assetTotal,asset){
                  return assetTotal+(Number(asset.download_count)||0);
                },0);
              },0);
              showDownloadCount(repository,total);
              return {repository:repository,total:total};
            });
        })).then(function(results){
          var totals=downloadsCache&&downloadsCache.totals?downloadsCache.totals:{};
          var updated=false;
          results.forEach(function(result){
            if(result.status==='fulfilled'){
              totals[result.value.repository]=result.value.total;
              updated=true;
            }
          });
          if(updated){
            var complete=allRepositories.every(function(repository){return Number.isFinite(totals[repository]);});
            var stamp=complete?Date.now():(downloadsCache&&downloadsCache.updatedAt)||0;
            try{DbakPrivacy.setItem(downloadsCacheKey,JSON.stringify({updatedAt:stamp,totals:totals}));}catch(error){}
          }
        });
      }
      window.addEventListener('load',function(){
        if('requestIdleCallback' in window)requestIdleCallback(refreshDownloadCounts,{timeout:2500});
        else setTimeout(refreshDownloadCounts,0);
      },{once:true});
    }
  }
  document.querySelectorAll('.contact-form').forEach(function(form){
    var service=form.elements.service;
    var plan=form.elements.plan;
    var planField=plan.closest('.website-plan');
    var feedback=form.querySelector('.contact-feedback');
    var button=form.querySelector('button[type="submit"]');
    var pending=false;
    function updatePlan(){
      var website=service.value==='Websites';
      planField.hidden=!website;
      plan.disabled=!website;
      plan.required=website;
    }
    service.addEventListener('change',updatePlan);
    updatePlan();
    button.disabled=false;
    form.addEventListener('submit',async function(event){
      event.preventDefault();
      if(pending)return;
      pending=true;
      button.disabled=true;
      feedback.classList.remove('is-error');
      feedback.textContent='Sending your enquiry…';
      try{
        var response=await fetch('https://dbak91-ai-playground.azurewebsites.net/api/contact',{
          method:'POST',
          headers:{'Content-Type':'application/json'},
          body:JSON.stringify({
            service:service.value,
            plan:plan.disabled?'':plan.value,
            name:form.elements.name.value.trim(),
            email:form.elements.email.value.trim(),
            message:form.elements.message.value.trim(),
            website:form.elements.website.value
          })
        });
        var result=await response.json().catch(function(){return {};});
        if(!response.ok)throw new Error(result.error||'Your enquiry could not be sent just now.');
        form.reset();
        updatePlan();
        feedback.textContent=result.message||'Thanks — your enquiry has been sent.';
      }catch(error){
        feedback.classList.add('is-error');
        feedback.textContent=error.message||'Your enquiry could not be sent just now. Please email hello@dbak91.co.uk.';
      }finally{
        pending=false;
        button.disabled=false;
      }
    });
  });
  var playground=document.getElementById('playground-form');
  if(playground){
    var prompt=document.getElementById('playground-prompt');
    var feedback=document.getElementById('playground-feedback');
    var status=document.getElementById('playground-status');
    var transcript=document.getElementById('playground-transcript');
    var button=playground.querySelector('button[type="submit"]');
    var count=document.getElementById('playground-count');
    var termInput=document.getElementById('playground-term');
    var lastField=null;
    var messages=[];
    var maxTurns=5;
    var pending=false;
    button.disabled=false;
    if(termInput)termInput.disabled=false;

    function addMessage(role,text){
      var message=document.createElement('div');
      message.className='playground-message'+(role==='user'?' is-user':'');
      var label=document.createElement('span');
      label.className='status-label';
      label.textContent=role==='user'?'You':'Dbak91 / AI';
      var paragraph=document.createElement('p');
      paragraph.textContent=text;
      message.append(label,paragraph);
      transcript.insertBefore(message,transcript.querySelector('.playground-cursor-line'));
      message.scrollIntoView({behavior:'smooth',block:'nearest'});
      return {message:message,paragraph:paragraph,label:label};
    }

    // The model is told to answer in plain text. This tidies anything that slips through so no
    // markdown syntax shows in the terminal, and hides half-streamed citation links.
    function cleanAnswer(text){
      return text
        .replace(/\[([^\]]+)\]\(https?:\/\/[^)\s]*\)/g,'$1')
        .replace(/\s*\[[^\]]*(?:\]\([^)]*)?$/,'')
        .replace(/^```.*$/gm,'')
        .replace(/\*\*([^*]+)\*\*/g,'$1')
        .replace(/__([^_]+)__/g,'$1')
        .replace(/`([^`\n]*)`/g,'$1')
        .replace(/^#{1,6}\s+/gm,'')
        .replace(/^(\s*)[*•]\s+/gm,'$1- ')
        .replace(/\n{3,}/g,'\n\n');
    }

    function addSources(reply,sources){
      if(!sources.length)return;
      var box=document.createElement('div');
      box.className='playground-sources';
      var heading=document.createElement('span');
      heading.className='status-label';
      heading.textContent='Sources';
      box.appendChild(heading);
      sources.slice(0,4).forEach(function(source){
        var link=document.createElement('a');
        link.href=source.url;
        link.target='_blank';
        link.rel='noopener noreferrer';
        link.textContent=(source.title||source.host).slice(0,70);
        var host=document.createElement('small');
        host.textContent=source.host;
        var row=document.createElement('div');
        row.append(link,host);
        box.appendChild(row);
      });
      reply.message.appendChild(box);
    }

    async function streamReply(response,reply){
      var reader=response.body.getReader();
      var decoder=new TextDecoder();
      var buffer='';
      var raw='';
      var sources=[];
      var searched=false;
      var failed=false;
      // Replies appear a word at a time at a steady terminal pace, however fast the model streams them.
      // A long backlog bumps it to two or three words per tick so the answer never lags far behind.
      var shown=0;
      var rendered='';
      var streamDone=false;
      var reduceMotion=window.matchMedia&&window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      var ticker=null;
      var typing=new Promise(function(resolve){
        ticker=setInterval(function(){
          var full=cleanAnswer(raw);
          // While streaming, hold back a half-received word until its trailing space arrives.
          var limit=streamDone?full.length:Math.max(shown,full.search(/\S*$/));
          var backlog=limit-shown;
          if(backlog>0){
            if(reduceMotion||document.hidden){
              shown=limit;
            }else{
              var words=backlog>600?3:backlog>250?2:1;
              var next=/\s*\S+\s?/y;
              for(var i=0;i<words&&shown<limit;i++){
                next.lastIndex=shown;
                var match=next.exec(full);
                shown=match?Math.min(limit,match.index+match[0].length):limit;
              }
            }
            var upTo=full.slice(0,shown);
            if(rendered&&upTo.indexOf(rendered)===0&&upTo.length>rendered.length){
              var fresh=document.createElement('span');
              fresh.className='fresh';
              fresh.textContent=upTo.slice(rendered.length);
              reply.paragraph.appendChild(fresh);
            }else{
              reply.paragraph.textContent=upTo;
            }
            rendered=upTo;
            reply.message.scrollIntoView({block:'nearest'});
          }
          if(streamDone&&shown>=cleanAnswer(raw).length){
            clearInterval(ticker);
            resolve();
          }
        },70);
      });
      reply.message.classList.add('is-typing');
      function noteSource(annotation){
        try{
          var url=new URL(annotation.url);
          if(url.protocol!=='https:'&&url.protocol!=='http:')return;
          if(sources.some(function(known){return known.url===url.href;}))return;
          sources.push({url:url.href,host:url.hostname.replace(/^www\./,''),title:String(annotation.title||'').trim()});
        }catch(error){}
      }
      function append(line){
        if(!line.startsWith('data:'))return;
        var data=line.slice(5).trim();
        if(!data||data==='[DONE]')return;
        var event;
        try{event=JSON.parse(data);}catch(error){return;}
        var type=event.type;
        if(type==='response.output_text.delta'&&typeof event.delta==='string'){
          if(searched&&status.textContent==='Searching the web')status.textContent='Thinking / Streaming';
          raw+=event.delta;
        }else if(type==='response.web_search_call.in_progress'||type==='response.web_search_call.searching'){
          searched=true;
          status.textContent='Searching the web';
          feedback.textContent='Searching the web for current information…';
          reply.label.textContent='Dbak91 / AI · web search';
        }else if(type==='response.output_text.annotation.added'&&event.annotation&&event.annotation.type==='url_citation'&&event.annotation.url){
          noteSource(event.annotation);
        }else if(type==='response.failed'||type==='error'){
          failed=true;
        }else if(event.choices&&event.choices[0]&&event.choices[0].delta&&typeof event.choices[0].delta.content==='string'){
          raw+=event.choices[0].delta.content;
        }
      }
      try{
        while(true){
          var part=await reader.read();
          buffer+=decoder.decode(part.done?undefined:part.value,{stream:!part.done});
          var lines=buffer.split('\n');
          buffer=lines.pop();
          lines.forEach(append);
          if(part.done){if(buffer)append(buffer);break;}
        }
        streamDone=true;
        await typing;
        var answer=cleanAnswer(raw).trim();
        if(failed&&!answer)throw new Error('The model could not finish that answer. Please try again.');
        reply.paragraph.textContent=answer;
        addSources(reply,sources);
        return answer;
      }finally{
        clearInterval(ticker);
        reply.message.classList.remove('is-typing');
      }
    }

    // The box below and the terminal prompt are two views of one message: typing in either updates the other,
    // and Enter at the prompt sends it.
    // Enter sends from either field; Shift+Enter adds a new line in the box. Phone keyboards that report
    // no key name fall through to the browser's own Enter-to-submit on the terminal prompt.
    function sendOnEnter(event){
      if(event.key!=='Enter'||event.shiftKey||event.isComposing)return;
      event.preventDefault();
      if(event.target.value.trim()&&!pending&&!prompt.disabled)playground.requestSubmit();
    }
    function syncFields(source){
      var other=source===prompt?termInput:prompt;
      if(other&&other.value!==source.value)other.value=source.value;
      count.textContent=source.value.length;
      lastField=source;
    }
    prompt.addEventListener('input',function(){syncFields(prompt);});
    if(termInput){
      termInput.addEventListener('input',function(){syncFields(termInput);});
      termInput.addEventListener('keydown',sendOnEnter);
    }
    prompt.addEventListener('keydown',sendOnEnter);
    prompt.addEventListener('input',function(){
      count.textContent=prompt.value.length;
    });
    playground.addEventListener('submit',async function(event){
      event.preventDefault();
      var text=prompt.value.trim();
      var turns=messages.filter(function(message){return message.role==='user';}).length;
      if(pending||!text||turns>=maxTurns)return;
      pending=true;
      transcript.classList.add('is-busy');
      button.disabled=true;
      status.textContent='Thinking / Streaming';
      feedback.textContent='Generating a reply…';
      var user=addMessage('user',text);
      var reply=addMessage('assistant','');
      var nextMessages=messages.concat({role:'user',content:text});
      var controller=new AbortController();
      var timeout=setTimeout(function(){controller.abort();},65000);
      try{
        var response=await fetch('https://dbak91-ai-playground.azurewebsites.net/api/chat',{
          method:'POST',
          headers:{'Content-Type':'application/json'},
          body:JSON.stringify({messages:nextMessages}),
          signal:controller.signal
        });
        if(!response.ok||!response.body){
          var problem=await response.json().catch(function(){return {};});
          throw new Error(problem.error||'The playground is temporarily unavailable.');
        }
        var answer=await streamReply(response,reply);
        if(!answer)throw new Error('The model returned an empty reply.');
        messages=nextMessages.concat({role:'assistant',content:answer.slice(0,1000)});
        prompt.value='';
        if(termInput)termInput.value='';
        count.textContent='0';
        turns+=1;
        if(turns>=maxTurns){
          prompt.disabled=true;
          if(termInput)termInput.disabled=true;
          feedback.textContent='Session complete. Refresh the page to start another.';
        }else{
          feedback.textContent=(maxTurns-turns)+' messages remaining in this session.';
        }
        status.textContent='Online / Azure AI';
      }catch(error){
        user.message.remove();
        reply.message.remove();
        feedback.textContent=error.name==='AbortError'?'The request timed out. Please try again.':(error.message||'The playground is temporarily unavailable.');
        status.textContent='Unavailable / Retry';
      }finally{
        clearTimeout(timeout);
        pending=false;
        transcript.classList.remove('is-busy');
        button.disabled=prompt.disabled;
        if(!prompt.disabled)(lastField||prompt).focus();
      }
    });
  }
  var links=document.querySelectorAll('.page-nav a[href^="#"]');
  if(!('IntersectionObserver' in window)||!links.length){return;}
  var map={};
  links.forEach(function(a){map[a.getAttribute('href').slice(1)]=a;});
  var io=new IntersectionObserver(function(es){
    es.forEach(function(e){
      if(e.isIntersecting&&map[e.target.id]){
        links.forEach(function(a){a.removeAttribute('aria-current');});
        map[e.target.id].setAttribute('aria-current','location');
      }
    });
  },{rootMargin:'-40% 0px -55% 0px'});
  Object.keys(map).forEach(function(id){var s=document.getElementById(id);if(s){io.observe(s);}});
})();

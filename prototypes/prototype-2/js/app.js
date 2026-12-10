(function(){
var P=window.PRODUCTS||[],C=window.CATEGORIES||[];
var $=function(s,r){return (r||document).querySelector(s)};
var qs=new URLSearchParams(location.search);
var page=document.body.dataset.page;
var BRAND="TitanBuildPC";
var SELLER_STYLE_TERMS=[
"Ready for your setup",
"High-performance X3D gaming PC",
"Next-gen gaming in a white ARGB case",
"5 YEARS. MORE PEACE OF MIND.",
"PARTS + LABOUR COVER · THREE FULL YEARS",
"COVERED FOR THE LONG RUN"
];

function esc(s){return String(s==null?"":s).replace(/[&<>"']/g,function(c){return {"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]})}
function money(n,c){var cur=(c||"GBP").toUpperCase();return (cur==="GBP"?"£":cur+" ")+Number(n||0).toFixed(2)}
function getCart(){try{return JSON.parse(DbakPrivacy.getItem("cart"))||{}}catch(e){return {}}}
function saveCart(c){try{DbakPrivacy.setItem("cart",JSON.stringify(c))}catch(e){}}
function cartCount(){return Object.values(getCart()).reduce(function(a,b){return a+Number(b||0)},0)}
function addToCart(id,q){var product=P.filter(function(p){return p.id===String(id)})[0];if(!product||product.stock<1)return;var c=getCart();c[id]=Math.min(product.stock,Number(c[id]||0)+q);saveCart(c);renderHeader()}
function getCompare(){try{return (JSON.parse(DbakPrivacy.getItem("systemDeskCompare"))||[]).map(String).filter(function(id){return P.some(function(p){return p.id===id})}).slice(0,3)}catch(e){return []}}
function saveCompare(ids){try{DbakPrivacy.setItem("systemDeskCompare",JSON.stringify(ids))}catch(e){}}
function toggleCompare(id){var ids=getCompare(),index=ids.indexOf(String(id));if(index>=0){ids.splice(index,1);saveCompare(ids);return true}if(ids.length>=3)return false;ids.push(String(id));saveCompare(ids);return true}
function comparisonRows(p){var s=p.specs||{};return {"Price":money(p.price,p.currency),"Graphics":p.gpu,"Processor":p.cpu,"Memory":s["RAM Size"]||"Not listed","Storage":s["SSD Capacity"]||s["Hard Drive Capacity"]||"Not listed","Condition":p.condition||"Not specified","Availability":p.stock>0?"In stock":"Out of stock"}}
function renderCompareUI(){
var tray=$("#compare-tray");if(!tray)return;
var ids=getCompare(),products=ids.map(function(id){return P.filter(function(p){return p.id===id})[0]}).filter(Boolean),summary=$("#compare-summary"),open=$("#open-compare");
tray.hidden=!products.length;
if(summary)summary.textContent=products.map(function(p){return p.name}).join(" · ");
if(open){open.disabled=products.length<2;open.textContent=products.length<2?"Pin one more system":"Compare "+products.length+" systems"}
document.querySelectorAll("[data-compare-id]").forEach(function(button){var selected=ids.indexOf(String(button.dataset.compareId))>=0;button.setAttribute("aria-pressed",String(selected));button.textContent=selected?"Pinned ✓":"＋ Pin to compare"});
}
function showComparison(){
var dialog=$("#compare-dialog"),table=$("#compare-table"),ids=getCompare(),products=ids.map(function(id){return P.filter(function(p){return p.id===id})[0]}).filter(Boolean);
if(!dialog||!table||products.length<2)return;
var rows=Object.keys(comparisonRows(products[0]));
table.innerHTML='<table><thead><tr><th scope="col">Build detail</th>'+products.map(function(p){return '<th scope="col"><a href="product.html?id='+encodeURIComponent(p.id)+'">'+esc(p.name)+'</a></th>'}).join("")+'</tr></thead><tbody>'+rows.map(function(label){return '<tr><th scope="row">'+esc(label)+'</th>'+products.map(function(p){return '<td>'+esc(comparisonRows(p)[label])+'</td>'}).join("")+'</tr>'}).join("")+'</tbody></table>';
dialog.hidden=false;
var close=$("[data-close-compare]",dialog);if(close)close.focus();
}
function toArray(v){if(Array.isArray(v))return v;return v?[v]:[]}
function firstImage(p){return toArray(p.images)[0]||""}
function cleanText(v){var s=String(v||"");s=s.replace(/[\u{1F000}-\u{1FAFF}\u2600-\u27BF\u20E3\uFE0E\uFE0F\u200D]/gu,"").replace(/\s+/g," ").trim();return s}
function textPreview(v){var s=cleanText(v);return s.length>220?s.slice(0,220)+"…":s}
function stockHtml(p){return p.stock===0?'<span class="stock low">Out of stock</span>':p.stock<3?'<span class="stock low">Only '+p.stock+' left</span>':'<span class="stock">In stock</span>'}

P=P.map(function(p){
return {
id:String(p.id),
name:p.name||"Listing",
cat:p.cat||"gaming-pcs",
price:Number(p.price||0),
currency:p.currency||"GBP",
stock:Number(p.stock||0),
badge:p.badge||"",
desc:cleanText(p.desc),
condition:p.condition||"",
seller:p.seller||"",
listingId:p.listingId||p.id,
externalUrl:p.externalUrl||"",
gpu:p.gpu||"Not specified",
cpu:p.cpu||"Not specified",
images:toArray(p.images),
specs:p.specs||{}
}});

function card(p){
var img=firstImage(p);
return '<article class="card">'+(p.badge?'<span class="condition-label">'+esc(p.badge)+' condition</span>':'')+
'<a href="product.html?id='+encodeURIComponent(p.id)+'"><div class="thumb">'+(img?'<img src="'+esc(img)+'" alt="'+esc(p.name)+'">':'<div class="noimg">No image</div>')+'</div></a>'+
'<div class="card-body"><h3><a href="product.html?id='+encodeURIComponent(p.id)+'">'+esc(p.name)+'</a></h3><div class="meta">'+esc(p.gpu)+' • '+esc(p.cpu)+'</div><div class="price">'+money(p.price,p.currency)+' <small>sample price</small></div>'+stockHtml(p)+'</div>'+
(p.stock?'<button class="btn" data-add="'+p.id+'">Add to basket</button>':'<a class="btn outline" href="product.html?id='+encodeURIComponent(p.id)+'">View details</a>')+'</article>'
}

function systemCard(p,index){
var img=firstImage(p),ram=p.specs["RAM Size"]||"RAM not listed",storage=p.specs["SSD Capacity"]||p.specs["Hard Drive Capacity"]||"Storage not listed";
return '<article class="system-card"><div class="system-card-index"><span>BUILD / '+String(index+1).padStart(2,"0")+'</span>'+stockHtml(p)+'</div><a class="system-card-image" href="product.html?id='+encodeURIComponent(p.id)+'">'+(img?'<img src="'+esc(img)+'" alt="'+esc(p.name)+'">':'<span class="noimg">Image unavailable</span>')+'</a><div class="system-card-copy"><div class="system-card-kicker">'+esc(p.cat.replace(/-/g," "))+' · '+esc(p.condition||"New")+'</div><h2><a href="product.html?id='+encodeURIComponent(p.id)+'">'+esc(p.name)+'</a></h2><p>'+esc(p.gpu)+' / '+esc(p.cpu)+'</p><div class="system-card-specs"><span><small>MEMORY</small>'+esc(ram)+'</span><span><small>STORAGE</small>'+esc(storage)+'</span></div></div><div class="system-card-actions"><strong>'+money(p.price,p.currency)+'</strong><button class="pin-button" type="button" data-compare-id="'+esc(p.id)+'" aria-pressed="false">＋ Pin to compare</button>'+(p.stock?'<button class="btn" type="button" data-add="'+esc(p.id)+'">Add to basket</button>':'<span class="stock low">Out of stock</span>')+'<a href="product.html?id='+encodeURIComponent(p.id)+'">Open dossier ↗</a></div></article>'
}

function renderHeader(){
var h=$("#site-header");
if(!h)return;
var topbar='<div class="topbar"><div class="container topbar-inner"><span>'+BRAND+' performance systems</span><span>Ready for your setup</span></div></div>';
var header='<div class="header"><div class="container header-row"><a class="logo" href="index.html"><img src="titanlogo.jpg" alt="'+BRAND+' logo" width="40" height="40"><span><strong>'+BRAND+'</strong><small>Custom systems, clearly specified</small></span></a>'+
'<form class="search" action="products.html"><input name="q" type="search" placeholder="Search GPUs, CPUs, listings" aria-label="Search" value="'+esc(page==="products"?qs.get("q")||"":"")+'"><button type="submit">Explore</button></form>'+
'<a class="cart-link" href="cart.html">Basket <em>'+cartCount()+'</em></a><button class="menu-toggle" aria-label="Menu" type="button">Menu</button></div></div>';
var nav='<nav class="nav" aria-label="Main"><div class="container"><ul><li><a href="index.html"'+(page==="home"?' class="active"':'')+'>System Desk</a></li><li><a href="products.html"'+(page==="products"&&!qs.get("cat")?' class="active"':'')+'>Inventory</a></li>'+
C.map(function(c){return '<li><a href="products.html?cat='+encodeURIComponent(c.id)+'"'+(qs.get("cat")===c.id?' class="active"':'')+'>'+esc(c.name)+'</a></li>'}).join("")+'</ul></div></nav>';
h.innerHTML=topbar+header+nav;
var mt=$(".menu-toggle",h);if(mt)mt.onclick=function(){var n=$(".nav",h);if(n)n.classList.toggle("open")}
}

function renderFooter(){
var f=$("#site-footer");
if(!f)return;
f.innerHTML='<div class="footer"><div class="container"><div class="cols">'+
'<div><h4>'+BRAND+'</h4><p>Ready for your setup.</p></div>'+
'<div><h4>Browse systems</h4><ul>'+C.map(function(c){return '<li><a href="products.html?cat='+encodeURIComponent(c.id)+'">'+esc(c.name)+'</a></li>'}).join("")+'</ul></div>'+
'<div><h4>Explore</h4><ul><li><a href="products.html">All systems</a></li><li><a href="cart.html">Basket</a></li></ul></div>'+
'<div><h4>System notes</h4><ul>'+SELLER_STYLE_TERMS.slice(0,4).map(function(t){return '<li>'+esc(t)+'</li>'}).join("")+'</ul></div></div>'+
'<div class="legal">Portfolio demo / '+BRAND+'.</div></div></div>'
}

function bindAdd(root){
if(!root)return;
root.addEventListener("click",function(e){
var b=e.target.closest("[data-add]");
if(!b)return;
addToCart(String(b.dataset.add),1);
b.textContent="Added ✓";
setTimeout(function(){b.textContent="Add to basket"},1200)
})
}

function home(){
var tiles=$("#tiles"),featured=$("#featured");
if(tiles)tiles.innerHTML=C.map(function(c,i){return '<a class="tile" href="products.html?cat='+encodeURIComponent(c.id)+'"><span class="tile-code" aria-hidden="true">'+String(i+1).padStart(2,"0")+'</span><strong>'+esc(c.name)+'</strong><small>Browse '+esc(c.name).toLowerCase()+'</small></a>'}).join("");
if(featured){
featured.innerHTML=P.slice().sort(function(a,b){return a.price-b.price}).slice(0,3).map(card).join("");
bindAdd(featured);
}
var usp=$(".usp");
if(usp)usp.innerHTML=SELLER_STYLE_TERMS.map(function(t){return '<div><span>BUILD NOTE</span><strong>'+esc(t)+'</strong></div>'}).join("");
var systemCount=$("#system-count");if(systemCount)systemCount.textContent=String(P.length).padStart(2,"0");
var form=$("#system-finder"),result=$("#finder-result");
function findMatch(e){
if(e)e.preventDefault();
if(!result)return;
var budget=Number($("#finder-budget").value||0),category=$("#finder-gpu").value;
var matches=P.filter(function(p){return p.stock>0&&(!budget||p.price<=budget)&&(!category||category==="any"||p.cat===category)}).sort(function(a,b){return b.price-a.price});
if(!matches.length){result.innerHTML='<div class="finder-empty"><strong>No direct match in that range.</strong><span>Try another budget or graphics direction, or browse every system.</span><a href="products.html">Open the full inventory ↗</a></div>';return}
var p=matches[0],img=firstImage(p);
result.innerHTML='<div class="finder-match"><span class="section-code">BEST FIT / '+(matches.length>1?matches.length+' MATCHES':'1 MATCH')+'</span><div class="finder-match-main">'+(img?'<img src="'+esc(img)+'" alt="'+esc(p.name)+'">':'')+'<div><span class="listing-kicker">'+esc(p.cat.replace(/-/g," "))+'</span><h3>'+esc(p.name)+'</h3><p>'+esc(p.gpu)+' · '+esc(p.cpu)+'</p></div><strong>'+money(p.price,p.currency)+'</strong></div><div class="finder-match-actions"><a href="product.html?id='+encodeURIComponent(p.id)+'">Inspect this configuration ↗</a><button class="btn" type="button" data-add="'+esc(p.id)+'">Add to basket</button></div></div>';
}
if(form){bindAdd(result);form.addEventListener("submit",findMatch);findMatch()}
}

function listing(){
var cat=qs.get("cat")||"",q=(qs.get("q")||"").toLowerCase(),title=$("#title"),crumb=$("#crumb"),tabs=$("#category-tabs"),grid=$("#grid");
var gpuSelect=$("#f-gpu"),cpuSelect=$("#f-cpu"),sortSelect=$("#sort"),stockOnly=$("#f-stock");
if(tabs)tabs.innerHTML='<button type="button" data-category="" class="'+(!cat?'active':'')+'">All systems <span>'+P.length+'</span></button>'+C.map(function(c){var total=P.filter(function(p){return p.cat===c.id}).length;return '<button type="button" data-category="'+esc(c.id)+'" class="'+(cat===c.id?'active':'')+'">'+esc(c.name)+' <span>'+total+'</span></button>'}).join("");
var gpuValues=Array.from(new Set(P.map(function(p){return p.gpu}).filter(Boolean))).sort(),cpuValues=Array.from(new Set(P.map(function(p){return p.cpu}).filter(Boolean))).sort();
if(gpuSelect)gpuSelect.innerHTML='<option value="">Any graphics</option>'+gpuValues.map(function(v){return '<option value="'+esc(v)+'">'+esc(v)+'</option>'}).join("");
if(cpuSelect)cpuSelect.innerHTML='<option value="">Any processor</option>'+cpuValues.map(function(v){return '<option value="'+esc(v)+'">'+esc(v)+'</option>'}).join("");
bindAdd(grid);
function draw(){
var category=C.filter(function(c){return c.id===cat})[0],stock=stockOnly&&stockOnly.checked,gpu=gpuSelect?gpuSelect.value:"",cpu=cpuSelect?cpuSelect.value:"";
if(title)title.textContent=category?category.name:(q?'Search: '+qs.get("q"):"All systems");
if(crumb)crumb.textContent=category?category.name:"All systems";
var list=P.filter(function(p){var hay=(p.name+" "+p.desc+" "+p.gpu+" "+p.cpu+" "+Object.values(p.specs||{}).join(" ")).toLowerCase();return (!cat||p.cat===cat)&&(!q||hay.indexOf(q)>-1)&&(!stock||p.stock>0)&&(!gpu||p.gpu===gpu)&&(!cpu||p.cpu===cpu)});
var sort=sortSelect?sortSelect.value:"";
if(sort==="low")list.sort(function(a,b){return a.price-b.price});
if(sort==="high")list.sort(function(a,b){return b.price-a.price});
if(sort==="name")list.sort(function(a,b){return a.name.localeCompare(b.name)});
var count=$("#count");if(count)count.textContent=String(list.length).padStart(2,"0");
if(grid)grid.innerHTML=list.length?list.map(systemCard).join(""):'<div class="inventory-empty"><span class="section-code">NO MATCHES</span><h2>No systems fit those filters.</h2><button type="button" class="btn outline" data-reset-inventory>Reset the inventory</button></div>';
renderCompareUI();
}
if(tabs)tabs.addEventListener("click",function(e){var b=e.target.closest("[data-category]");if(!b)return;cat=b.dataset.category;tabs.querySelectorAll("[data-category]").forEach(function(button){button.classList.toggle("active",button===b)});var params=new URLSearchParams(location.search);if(cat)params.set("cat",cat);else params.delete("cat");history.replaceState(null,"",location.pathname+(params.toString()?"?"+params.toString():""));draw()});
if(grid)grid.addEventListener("click",function(e){
var pin=e.target.closest("[data-compare-id]");
if(pin){var ok=toggleCompare(pin.dataset.compareId),feedback=$("#compare-feedback");if(feedback)feedback.textContent=ok?"":"You can pin up to three systems.";renderCompareUI();return}
if(e.target.closest("[data-reset-inventory]")){if(gpuSelect)gpuSelect.value="";if(cpuSelect)cpuSelect.value="";if(sortSelect)sortSelect.value="";if(stockOnly)stockOnly.checked=false;cat="";draw()}
});
if(gpuSelect)gpuSelect.onchange=draw;
if(cpuSelect)cpuSelect.onchange=draw;
if(sortSelect)sortSelect.onchange=draw;
if(stockOnly)stockOnly.onchange=draw;
var clear=$("#clear-compare"),open=$("#open-compare"),dialog=$("#compare-dialog");
if(clear)clear.onclick=function(){saveCompare([]);var feedback=$("#compare-feedback");if(feedback)feedback.textContent="";renderCompareUI()};
if(open)open.onclick=showComparison;
if(dialog)dialog.addEventListener("click",function(e){if(e.target.closest("[data-close-compare]"))dialog.hidden=true});
document.addEventListener("keydown",function(e){if(e.key==="Escape"&&dialog)dialog.hidden=true});
draw();
}

function detail(){
var p=P.filter(function(x){return String(x.id)===String(qs.get("id"))})[0],m=$("#product");
if(!m)return;
if(!p){m.innerHTML='<p>Product not found. <a href="products.html">Browse all listings</a></p>';return}
var c=C.filter(function(x){return x.id===p.cat})[0]||{id:"",name:"Listings"};
document.title=p.name+" – "+BRAND;
if($("#crumb"))$("#crumb").innerHTML='<a href="products.html?cat='+encodeURIComponent(c.id)+'">'+esc(c.name)+'</a><span>/</span><span>'+esc(p.listingId)+'</span>';
var imgs=toArray(p.images),hero=imgs[0]||"",specs=p.specs||{},pin=getCompare().indexOf(p.id)>=0;
m.innerHTML='<header class="dossier-heading"><div><span class="section-code">SYSTEM DOSSIER / '+esc(p.listingId)+'</span><h1>'+esc(p.name)+'</h1><p>'+esc(c.name)+' · '+esc(p.condition||"Condition not specified")+'</p></div><span class="dossier-stock">'+stockHtml(p)+'</span></header>'+
'<div class="dossier-layout"><div class="dossier-gallery"><div class="dossier-image-stage">'+(hero?'<img id="main-img" src="'+esc(hero)+'" alt="'+esc(p.name)+'">':'<div class="noimg">Image unavailable</div>')+'<span class="image-index">01 / '+String(imgs.length).padStart(2,"0")+'</span></div>'+
(imgs.length>1?'<div class="dossier-thumbnails">'+imgs.slice(0,12).map(function(src,i){return '<button class="thumb-btn'+(i===0?' active':'')+'" data-img="'+esc(src)+'" type="button" aria-label="Show image '+(i+1)+'"><img src="'+esc(src)+'" alt=""></button>'}).join("")+'</div>':'')+'</div>'+
'<aside class="dossier-order"><span class="section-code">CONFIGURATION / '+esc(c.id.toUpperCase())+'</span><div class="dossier-price">'+money(p.price,p.currency)+'<small>Listed price</small></div><div class="dossier-order-facts"><div><span>Graphics</span><strong>'+esc(p.gpu)+'</strong></div><div><span>Processor</span><strong>'+esc(p.cpu)+'</strong></div><div><span>Memory</span><strong>'+esc(specs["RAM Size"]||"Not listed")+'</strong></div><div><span>Storage</span><strong>'+esc(specs["SSD Capacity"]||specs["Hard Drive Capacity"]||"Not listed")+'</strong></div></div>'+
(p.stock?'<label class="quantity-control">Quantity<input id="qty" type="number" min="1" max="'+p.stock+'" value="1"></label><button class="btn dossier-add" id="add" type="button">Add to build queue</button>':'<button class="btn dossier-add" disabled>Currently unavailable</button>')+
'<button class="pin-button" id="detail-pin" type="button" data-compare-id="'+esc(p.id)+'" aria-pressed="'+pin+'">'+(pin?'Pinned ✓':'＋ Pin to compare')+'</button><span id="detail-feedback" class="form-feedback" aria-live="polite"></span>'+(p.externalUrl?'<a class="external-link" href="'+esc(p.externalUrl)+'" target="_blank" rel="noopener">View original product listing ↗</a>':'')+'</aside></div>'+
'<section class="specification-sheet"><div class="section-heading"><div><span class="section-code">COMPONENT REGISTER / 01</span><h2>What’s inside</h2></div><span>'+Object.keys(specs).length+' listed details</span></div><dl>'+Object.keys(specs).map(function(k){return '<div><dt>'+esc(k)+'</dt><dd>'+esc(specs[k])+'</dd></div>'}).join("")+'</dl></section>'+
'<section class="dossier-description"><span class="section-code">BUILDER NOTES</span><h2>Configuration overview</h2><p>'+esc(textPreview(p.desc)||"No additional configuration notes were supplied.")+'</p></section>'+
'<section class="related-systems"><div class="section-heading"><div><span class="section-code">SAME PLATFORM / NEXT OPTIONS</span><h2>Related configurations</h2></div><a href="products.html?cat='+encodeURIComponent(c.id)+'">Browse this platform ↗</a></div><div class="grid" id="related"></div></section>';
var addBtn=$("#add");if(addBtn)addBtn.onclick=function(){var qty=Math.max(1,Math.min(p.stock,parseInt($("#qty").value,10)||1));addToCart(p.id,qty);addBtn.textContent="Added to queue ✓";setTimeout(function(){addBtn.textContent="Add to build queue"},1200)};
var pin=$("#detail-pin");if(pin)pin.onclick=function(){var feedback=$("#detail-feedback"),ok=toggleCompare(p.id),selected=getCompare().indexOf(p.id)>=0;if(feedback)feedback.textContent=!ok?"You can pin up to three systems.":(selected&&getCompare().length===1?"Pin one more system from inventory to compare.":"");pin.setAttribute("aria-pressed",String(selected));pin.textContent=selected?"Pinned ✓":"＋ Pin to compare"};
m.addEventListener("click",function(e){var b=e.target.closest("[data-img]");if(!b)return;var t=$("#main-img",m);if(t)t.src=b.dataset.img;m.querySelectorAll(".thumb-btn").forEach(function(x){x.classList.toggle("active",x===b)})});
var related=$("#related");if(related){related.innerHTML=P.filter(function(x){return x.cat===p.cat&&x.id!==p.id}).slice(0,3).map(card).join("");bindAdd(related)}
}

function cart(){
var box=$("#cart");
if(!box)return;
function draw(){
var c=getCart(),ids=Object.keys(c).filter(function(id){return P.some(function(p){return p.id===id})&&Number(c[id])>0}),total=0,unitCount=0;
if(!ids.length){box.innerHTML='<div class="queue-empty"><span class="section-code">NO CONFIGURATIONS YET</span><h2>Your build queue is clear.</h2><p>Pin a system from inventory or add one to start planning your setup.</p><a class="btn" href="products.html">Explore the inventory ↗</a></div>';return}
var rows=ids.map(function(id){var p=P.filter(function(x){return x.id===id})[0],qty=Math.max(1,Math.min(p.stock||1,Number(c[id])||1)),line=p.price*qty,img=firstImage(p);total+=line;unitCount+=qty;return '<article class="queue-item"><a class="queue-image" href="product.html?id='+encodeURIComponent(p.id)+'">'+(img?'<img src="'+esc(img)+'" alt="'+esc(p.name)+'">':'<span class="noimg">No image</span>')+'</a><div class="queue-item-copy"><span class="section-code">'+esc(p.cat.replace(/-/g," "))+' / '+esc(p.listingId)+'</span><h2><a href="product.html?id='+encodeURIComponent(p.id)+'">'+esc(p.name)+'</a></h2><p>'+esc(p.gpu)+' · '+esc(p.cpu)+'</p><button class="text-button" type="button" data-rm="'+esc(p.id)+'">Remove from queue</button></div><div class="queue-quantity"><span>QTY</span><button type="button" data-qty="-1" data-id="'+esc(p.id)+'" aria-label="Decrease quantity">−</button><strong>'+qty+'</strong><button type="button" data-qty="1" data-id="'+esc(p.id)+'" aria-label="Increase quantity"'+(qty>=p.stock?' disabled':'')+'>+</button></div><strong class="queue-line-price">'+money(line,p.currency)+'</strong></article>'});
var delivery=total>=99?0:4.99;
box.innerHTML='<div class="queue-items"><div class="queue-items-heading"><span>'+String(unitCount).padStart(2,"0")+' BUILD UNITS</span><span>CONFIGURATION / PRICE</span></div>'+rows.join("")+'</div><aside class="queue-summary"><span class="section-code">BUILD SHEET / TOTALS</span><h2>Ready when you are.</h2><div><span>Systems</span><strong>'+ids.length+'</strong></div><div><span>Build subtotal</span><strong>'+money(total,"GBP")+'</strong></div><div><span>Delivery estimate</span><strong>'+(delivery?money(delivery,"GBP"):"Included")+'</strong></div><div class="queue-total"><span>Estimated total</span><strong>'+money(total+delivery,"GBP")+'</strong></div><button class="btn" id="export-build" type="button">Export build sheet ↓</button><p id="export-message" aria-live="polite">Download a plain-text summary of these configurations.</p></aside>';
var exportButton=$("#export-build");if(exportButton)exportButton.onclick=function(){var lines=[BRAND+" / BUILD SHEET","",...ids.map(function(id){var p=P.filter(function(x){return x.id===id})[0],qty=Math.max(1,Math.min(p.stock||1,Number(c[id])||1));return [p.name,"Quantity: "+qty,"Graphics: "+p.gpu,"Processor: "+p.cpu,"Unit price: "+money(p.price,p.currency),"Line total: "+money(p.price*qty,p.currency),""]}).flat(),"Estimated total: "+money(total+delivery,"GBP")];var link=document.createElement("a"),url=URL.createObjectURL(new Blob([lines.join("\n")],{type:"text/plain"}));link.href=url;link.download="titanbuildpc-build-sheet.txt";link.click();URL.revokeObjectURL(url);$("#export-message").textContent="Build sheet downloaded."}
}
box.addEventListener("click",function(e){var remove=e.target.closest("[data-rm]");if(remove){var c=getCart();delete c[remove.dataset.rm];saveCart(c);renderHeader();draw();return}var change=e.target.closest("[data-qty]");if(change){var c=getCart(),id=change.dataset.id,p=P.filter(function(x){return x.id===id})[0];if(!p)return;c[id]=Math.max(1,Math.min(p.stock||1,Number(c[id]||1)+Number(change.dataset.qty)));saveCart(c);renderHeader();draw()}});
draw();
}

renderHeader();
renderFooter();
({home:home,products:listing,product:detail,cart:cart})[page]();
})();

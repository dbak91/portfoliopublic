(function(){
var P=window.PRODUCTS||[],C=window.CATEGORIES||[];
var $=function(s,r){return (r||document).querySelector(s)};
var qs=new URLSearchParams(location.search);
var page=document.body.dataset.page;
var BRAND="TitanBuildPC";
var SELLER_STYLE_TERMS=[
"GAME READY. FUTURE READY. STYLE READY.",
"BUILT FOR YOUR NEXT LEVEL",
"FAST · RELIABLE · GAME-READY",
"LEVEL UP YOUR SETUP.",
"READY TO PLUG & PLAY",
"HIGH-PERFORMANCE X3D GAMING PC"
];

function esc(s){return String(s==null?"":s).replace(/[&<>"']/g,function(c){return {"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]})}
function money(n,c){var cur=(c||"GBP").toUpperCase();return (cur==="GBP"?"£":cur+" ")+Number(n||0).toFixed(2)}
function getCart(){try{return JSON.parse(DbakPrivacy.getItem("cart"))||{}}catch(e){return {}}}
function saveCart(c){try{DbakPrivacy.setItem("cart",JSON.stringify(c))}catch(e){}}
function cartCount(){return Object.values(getCart()).reduce(function(a,b){return a+Number(b||0)},0)}
function addToCart(id,q){var c=getCart();c[id]=(c[id]||0)+q;saveCart(c);renderHeader()}
function toArray(v){if(Array.isArray(v))return v;return v?[v]:[]}
function firstImage(p){return toArray(p.images)[0]||""}
function cleanText(v){var s=String(v||"");s=s.replace(/\s+/g," ").trim();return s}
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
return '<article class="card">'+(p.badge?'<span class="badge">'+esc(p.badge)+'</span>':'')+
'<a href="product.html?id='+encodeURIComponent(p.id)+'"><div class="thumb">'+(img?'<img src="'+esc(img)+'" alt="'+esc(p.name)+'">':'<div class="noimg">No image</div>')+'</div><h3>'+esc(p.name)+'</h3></a>'+
'<div class="meta">'+esc(p.gpu)+' • '+esc(p.cpu)+'</div><div class="price">'+money(p.price,p.currency)+' <small>sample price</small></div>'+stockHtml(p)+
(p.stock?'<button class="btn" data-add="'+p.id+'">Add to basket</button>':'<a class="btn outline" href="product.html?id='+encodeURIComponent(p.id)+'">View details</a>')+'</article>'
}

function renderHeader(){
var h=$("#site-header");
if(!h)return;
h.innerHTML='<div class="topbar"><div class="container"><span>GAME READY. FUTURE READY. STYLE READY.</span><span>Free UK delivery over £99</span></div></div>'+
'<div class="header"><div class="container"><a class="logo" href="index.html"><img src="grok_1792303439585.jpg" alt="'+BRAND+' logo"></a>'+
'<form class="search" action="products.html"><input name="q" type="search" placeholder="Search listings" aria-label="Search" value="'+esc(page==="products"?qs.get("q")||"":"")+'"><button type="submit">Search</button></form>'+
'<a class="cart-link" href="cart.html">🛒 Basket ('+cartCount()+')</a><button class="menu-toggle" aria-label="Menu" type="button">☰</button></div></div>'+
'<nav class="nav" aria-label="Main"><div class="container"><ul><li><a href="index.html"'+(page==="home"?' class="active"':'')+'>Home</a></li><li><a href="products.html"'+(page==="products"&&!qs.get("cat")?' class="active"':'')+'>All listings</a></li>'+
C.map(function(c){return '<li><a href="products.html?cat='+encodeURIComponent(c.id)+'"'+(qs.get("cat")===c.id?' class="active"':'')+'>'+esc(c.name)+'</a></li>'}).join("")+'</ul></div></nav>';
var mt=$(".menu-toggle",h);if(mt)mt.onclick=function(){var n=$(".nav",h);if(n)n.classList.toggle("open")}
}

function renderFooter(){
var f=$("#site-footer");
if(!f)return;
f.innerHTML='<div class="footer"><div class="container"><div class="cols">'+
'<div><h4>'+BRAND+'</h4><p>BUILT FOR YOUR NEXT LEVEL.</p></div>'+
'<div><h4>Hardware Categories</h4><ul>'+C.map(function(c){return '<li><a href="products.html?cat='+encodeURIComponent(c.id)+'">'+esc(c.name)+'</a></li>'}).join("")+'</ul></div>'+
'<div><h4>Marketplace</h4><ul><li><a href="products.html">All listings</a></li><li><a href="cart.html">Basket</a></li></ul></div>'+
'<div><h4>Seller style terms</h4><ul>'+SELLER_STYLE_TERMS.map(function(t){return '<li>'+esc(t)+'</li>'}).join("")+'</ul></div></div>'+
'<div class="legal">Portfolio demo / '+BRAND+'. New storefront prototype with complete hardware details and gallery-rich listings.</div></div></div>'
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
if(tiles)tiles.innerHTML=C.map(function(c){return '<a class="tile" href="products.html?cat='+encodeURIComponent(c.id)+'"><span class="ico">'+esc(c.icon||"🖥️")+'</span>'+esc(c.name)+'</a>'}).join("");
if(featured){
featured.innerHTML=P.slice().sort(function(a,b){return b.price-a.price}).slice(0,4).map(card).join("");
bindAdd(featured);
}
var usp=$(".usp");
if(usp){
usp.innerHTML=SELLER_STYLE_TERMS.map(function(t){return '<div><strong>✔ '+esc(t)+'</strong><br>Performance-first custom gaming systems</div>'}).join("");
}
}

function listing(){
var cat=qs.get("cat")||"",q=(qs.get("q")||"").toLowerCase();
var c=C.filter(function(x){return x.id===cat})[0];
var title=$("#title"),crumb=$("#crumb");
if(title)title.textContent=c?c.name:(q?'Results for "'+qs.get("q")+'"':"All listings");
if(crumb)crumb.textContent=c?c.name:"All listings";

var catSelect=$("#f-cat"),gpuSelect=$("#f-gpu"),cpuSelect=$("#f-cpu");
if(catSelect){
catSelect.innerHTML='<option value="">All categories</option>'+C.map(function(x){return '<option value="'+esc(x.id)+'"'+(x.id===cat?' selected':'')+'>'+esc(x.name)+'</option>'}).join("");
catSelect.onchange=function(){var np=new URLSearchParams(location.search);if(catSelect.value)np.set("cat",catSelect.value);else np.delete("cat");location.href="products.html"+(np.toString()?"?"+np.toString():"")}
}

var gpuValues=Array.from(new Set(P.map(function(x){return x.gpu}).filter(Boolean))).sort();
var cpuValues=Array.from(new Set(P.map(function(x){return x.cpu}).filter(Boolean))).sort();
if(gpuSelect)gpuSelect.innerHTML='<option value="">All GPUs</option>'+gpuValues.map(function(v){return '<option value="'+esc(v)+'">'+esc(v)+'</option>'}).join("");
if(cpuSelect)cpuSelect.innerHTML='<option value="">All CPUs</option>'+cpuValues.map(function(v){return '<option value="'+esc(v)+'">'+esc(v)+'</option>'}).join("");

var grid=$("#grid");
bindAdd(grid);
function draw(){
var stockOnly=$("#f-stock")&&$("#f-stock").checked;
var gpu=gpuSelect?gpuSelect.value:"";
var cpu=cpuSelect?cpuSelect.value:"";
var list=P.filter(function(p){
var hay=(p.name+" "+p.desc+" "+p.gpu+" "+p.cpu+" "+Object.values(p.specs||{}).join(" ")).toLowerCase();
return (!cat||p.cat===cat)&&(!q||hay.indexOf(q)>-1)&&(!stockOnly||p.stock>0)&&(!gpu||p.gpu===gpu)&&(!cpu||p.cpu===cpu)
});
var s=$("#sort")?$("#sort").value:"";
if(s==="low")list.sort(function(a,b){return a.price-b.price});
if(s==="high")list.sort(function(a,b){return b.price-a.price});
if(s==="name")list.sort(function(a,b){return a.name.localeCompare(b.name)});
if($("#count"))$("#count").textContent=list.length+" listing"+(list.length===1?"":"s");
if(grid)grid.innerHTML=list.length?list.map(card).join(""):"<p>No listings match your filters.</p>";
}
if($("#sort"))$("#sort").onchange=draw;
if($("#f-stock"))$("#f-stock").onchange=draw;
if(gpuSelect)gpuSelect.onchange=draw;
if(cpuSelect)cpuSelect.onchange=draw;
draw();
}

function detail(){
var p=P.filter(function(x){return String(x.id)===String(qs.get("id"))})[0],m=$("#product");
if(!m)return;
if(!p){m.innerHTML='<p>Product not found. <a href="products.html">Browse all listings</a></p>';return}
var c=C.filter(function(x){return x.id===p.cat})[0]||{id:"",name:"Listings"};
document.title=p.name+" – "+BRAND;
if($("#crumb"))$("#crumb").innerHTML='<a href="products.html?cat='+encodeURIComponent(c.id)+'">'+esc(c.name)+'</a> › '+esc(p.name);
var imgs=toArray(p.images),hero=imgs[0]||"";
m.innerHTML='<div class="detail"><div class="media">'+(hero?'<img class="bigimg" id="main-img" src="'+esc(hero)+'" alt="'+esc(p.name)+'">':'<div class="big noimg">No image</div>')+
(imgs.length>1?'<div class="thumbs">'+imgs.slice(0,8).map(function(src,i){return '<button class="thumb-btn'+(i===0?' active':'')+'" data-img="'+esc(src)+'" type="button"><img src="'+esc(src)+'" alt="Thumbnail '+(i+1)+'"></button>'}).join("")+'</div>':'')+'</div><div><h1>'+esc(p.name)+'</h1><p>'+esc(textPreview(p.desc))+'</p>'+
'<div class="meta-list"><div><strong>Condition:</strong> '+esc(p.condition||"Not specified")+'</div><div><strong>Seller:</strong> '+esc(p.seller||"Unknown")+'</div><div><strong>Listing ID:</strong> '+esc(p.listingId)+'</div><div><strong>GPU:</strong> '+esc(p.gpu)+'</div><div><strong>CPU:</strong> '+esc(p.cpu)+'</div></div>'+
'<div class="buybox"><div class="price">'+money(p.price,p.currency)+' <small>sample price</small></div><p>'+stockHtml(p)+'</p>'+
(p.stock?'<input class="qty" id="qty" type="number" min="1" max="'+p.stock+'" value="1" aria-label="Quantity"><button class="btn" id="add">Add to basket</button>':'<button class="btn" disabled>Out of stock</button>')+
(p.externalUrl?'<p><a class="btn outline ext-link" href="'+esc(p.externalUrl)+'" target="_blank" rel="noopener">View external listing</a></p>':'')+'</div></div></div>'+
'<section class="tabs"><h2>Listing Details</h2><table>'+Object.keys(p.specs).map(function(k){return '<tr><td>'+esc(k)+'</td><td>'+esc(p.specs[k])+'</td></tr>'}).join("")+'</table></section>'+
'<section><h2>Related hardware</h2><div class="grid" id="related"></div></section>';

var addBtn=$("#add");
if(addBtn)addBtn.onclick=function(){var qty=Math.max(1,Math.min(p.stock,parseInt($("#qty").value,10)||1));addToCart(p.id,qty);addBtn.textContent="Added ✓";setTimeout(function(){addBtn.textContent="Add to basket"},1200)};

m.addEventListener("click",function(e){var b=e.target.closest("[data-img]");if(!b)return;var t=$("#main-img",m);if(t)t.src=b.dataset.img;var all=m.querySelectorAll(".thumb-btn");all.forEach(function(x){x.classList.remove("active")});b.classList.add("active")});
var related=$("#related");if(related){related.innerHTML=P.filter(function(x){return x.cat===p.cat&&x.id!==p.id}).concat(P.filter(function(x){return x.cat!==p.cat})).slice(0,4).map(card).join("");bindAdd(related)}
}

function cart(){
var box=$("#cart");
if(!box)return;
function draw(){
var c=getCart(),ids=Object.keys(c).filter(function(id){return P.some(function(p){return String(p.id)===id})&&c[id]>0});
if(!ids.length){box.innerHTML='<p>Your basket is empty.</p><a class="btn" href="products.html">Browse listings</a>';return}
var total=0;
box.innerHTML=ids.map(function(id){
var p=P.filter(function(x){return String(x.id)===id})[0],qty=Number(c[id]||0),line=p.price*qty,img=firstImage(p);
total+=line;
return '<div class="cart-row"><div class="thumb">'+(img?'<img src="'+esc(img)+'" alt="'+esc(p.name)+'">':'<div class="noimg">No image</div>')+'</div><div><a href="product.html?id='+encodeURIComponent(p.id)+'"><strong>'+esc(p.name)+'</strong></a><br>Qty: '+qty+' × '+money(p.price,p.currency)+'</div><strong>'+money(line,p.currency)+'</strong><button class="linkbtn" data-rm="'+p.id+'">Remove</button></div>'
}).join("")+'<div class="summary"><p>Delivery: '+(total>=99?"Free":money(4.99,"GBP"))+'</p><h2>Total: '+money(total+(total>=99?0:4.99),"GBP")+'</h2><button class="btn" id="checkout">Proceed to checkout</button><p id="msg" aria-live="polite"></p></div>';
var ck=$("#checkout");if(ck)ck.onclick=function(){$("#msg").textContent="Prototype checkout is not implemented."}
}
box.addEventListener("click",function(e){var b=e.target.closest("[data-rm]");if(!b)return;var c=getCart();delete c[b.dataset.rm];saveCart(c);renderHeader();draw()});
draw();
}

renderHeader();
renderFooter();
({home:home,products:listing,product:detail,cart:cart})[page]();
})();

import { useState, useEffect, useCallback } from "react";

const TODAY = new Date().toISOString().split("T")[0];

const DEFAULT_RESTAURANTS = [
  { id:"r1", name:"Trattoria da Mario",   distance:5,  hasAC:true,  speed:3, price:12, quality:4 },
  { id:"r2", name:"Pizzeria Bella Napoli", distance:12, hasAC:false, speed:2, price:10, quality:3 },
  { id:"r3", name:"Bar Centrale",          distance:3,  hasAC:true,  speed:5, price:8,  quality:3 },
  { id:"r4", name:"Osteria del Borgo",     distance:20, hasAC:true,  speed:2, price:18, quality:5 },
  { id:"r5", name:"Sushi Garden",          distance:15, hasAC:true,  speed:3, price:15, quality:4 },
];

/* ── coefficienti ─────────────────────────────────────────────────── */
function recencyCoeff(days) {
  if (days === null) return 1.4;
  if (days === 0)    return 0.15;
  if (days <= 3)     return 0.55;
  if (days <= 7)     return 0.80;
  if (days <= 14)    return 1.00;
  return 1.25;
}
function distanceCoeff(d) {
  if (d <=  5) return 1.25;
  if (d <= 10) return 1.05;
  if (d <= 15) return 0.85;
  return 0.65;
}
function speedCoeff(s) {
  if (s >= 5) return 1.35;
  if (s === 4) return 1.15;
  if (s === 3) return 1.00;
  if (s === 2) return 0.75;
  return 0.55;
}
function priceCoeff(p) {
  if (p <= 8)  return 1.20;
  if (p <= 12) return 1.10;
  if (p <= 16) return 1.00;
  if (p <= 20) return 0.90;
  return 0.80;
}
function qualityCoeff(q) {
  if (q >= 5) return 1.25;
  if (q === 4) return 1.12;
  if (q === 3) return 1.00;
  if (q === 2) return 0.85;
  return 0.70;
}

function computeCoeff(r, ctx, lastVisits) {
  const lv   = lastVisits[r.id];
  const days = lv ? Math.floor((new Date(TODAY) - new Date(lv)) / 864e5) : null;
  let c = recencyCoeff(days);
  c *= priceCoeff(r.price ?? 12);
  c *= qualityCoeff(r.quality ?? 3);
  if (ctx.rain || ctx.hot) c *= distanceCoeff(r.distance);
  if (ctx.hot && r.hasAC)  c *= 1.10;
  if (ctx.fretta)           c *= speedCoeff(r.speed ?? 3);
  return { coeff: c, days };
}

function speedLabel(s)   { const n=s??3; return "⚡".repeat(n)+"·".repeat(5-n); }
function qualityLabel(q) { const n=q??3; return "⭐".repeat(n)+"·".repeat(5-n); }

function coeffReasons(r, ctx, days) {
  const parts = [];
  // recency
  if (days === null)    parts.push("🆕 Mai visitato +40%");
  else if (days === 0)  parts.push("🔴 Andati oggi −85%");
  else if (days <= 3)   parts.push(`⚠️ ${days}g fa −45%`);
  else if (days <= 7)   parts.push(`🟡 ${days}g fa −20%`);
  else if (days >= 15)  parts.push(`✅ ${days}g fa +25%`);
  // price
  const p = r.price ?? 12;
  if      (p <= 8)  parts.push("💰 Economico +20%");
  else if (p <= 12) parts.push("💰 Prezzo ok +10%");
  else if (p <= 16) parts.push("💳 Prezzo medio");
  else if (p <= 20) parts.push("💸 Caro −10%");
  else              parts.push("💸 Molto caro −20%");
  // quality
  const q = r.quality ?? 3;
  if      (q >= 5) parts.push("⭐ Eccellente +25%");
  else if (q === 4) parts.push("⭐ Buono +12%");
  else if (q === 3) parts.push("⭐ Nella media");
  else if (q === 2) parts.push("😕 Qualità bassa −15%");
  else              parts.push("😕 Qualità scarsa −30%");
  // weather + distance
  if ((ctx.rain || ctx.hot) && r.distance <= 5)  parts.push("📍 Vicinissimo +25%");
  if ((ctx.rain || ctx.hot) && r.distance > 15)  parts.push("📍 Lontano −35%");
  // AC solo se caldo
  if (ctx.hot && r.hasAC) parts.push("❄️ AC +10%");
  // fretta
  if (ctx.fretta) {
    const s = r.speed ?? 3;
    if      (s >= 5)  parts.push("⚡ Velocissimo +35%");
    else if (s === 4) parts.push("⚡ Veloce +15%");
    else if (s === 3) parts.push("⚡ Nella media");
    else if (s === 2) parts.push("🐌 Lento −25%");
    else              parts.push("🐌 Lentissimo −45%");
  }
  return parts;
}

/* ── colori ───────────────────────────────────────────────────────── */
const C = {
  bg:      "#F0EDE8",
  card:    "#FFFFFF",
  primary: "#C0392B",
  green:   "#1E6B3A",
  amber:   "#B45309",
  muted:   "#6B7280",
  border:  "#E5E0D8",
  text:    "#1A1A1A",
  sub:     "#4B5563",
  chip:    "#EDE9E3",
};
const rankColors = ["#B8860B","#888","#6B4226"];
const rankEmoji  = ["🥇","🥈","🥉"];

/* ─────────────────────────────────────────────────────────────────── */
export default function LunchVote() {
  const [phase,         setPhase]        = useState("loading");
  const [nameInput,     setNameInput]    = useState("");
  const [userName,      setUserName]     = useState("");
  const [restaurants,   setRestaurants]  = useState([]);
  const [votes,         setVotes]        = useState({});
  const [ctx,           setCtx]          = useState({ rain:false, hot:false, fretta:false });
  const [lastVisits,    setLastVisits]   = useState({});
  const [lastSync,      setLastSync]     = useState(null);
  const [pendingVisit,  setPendingVisit] = useState(null);
  const [showAdd,       setShowAdd]      = useState(false);
  const [newR,          setNewR]         = useState({ name:"", distance:"", hasAC:false, speed:3, price:"", quality:3 });
  const [expandedId,    setExpandedId]   = useState(null);

  /* ── caricamento ───────────────────────────────────────────────── */
  const loadData = useCallback(async () => {
    try {
      try {
        const r = await window.storage.get("restaurants", true);
        setRestaurants(JSON.parse(r.value));
      } catch {
        await window.storage.set("restaurants", JSON.stringify(DEFAULT_RESTAURANTS), true);
        setRestaurants(DEFAULT_RESTAURANTS);
      }
      try {
        const v = await window.storage.get(`votes:${TODAY}`, true);
        setVotes(JSON.parse(v.value));
      } catch { setVotes({}); }
      try {
        const c = await window.storage.get(`ctx:${TODAY}`, true);
        setCtx(JSON.parse(c.value));
      } catch { setCtx({ rain:false, hot:false, fretta:false }); }
      try {
        const lv = await window.storage.get("lastvisits", true);
        setLastVisits(JSON.parse(lv.value));
      } catch { setLastVisits({}); }
      setLastSync(new Date());
      setPhase(p => p === "loading" ? "name" : p);
    } catch(e) {
      console.error(e);
      setPhase(p => p === "loading" ? "name" : p);
    }
  }, []);

  useEffect(() => {
    loadData();
    const iv = setInterval(loadData, 4000);
    return () => clearInterval(iv);
  }, [loadData]);

  const myVote = userName
    ? (Object.entries(votes).find(([,vs]) => vs.includes(userName)) ?? [])[0] ?? null
    : null;

  /* ── vota ──────────────────────────────────────────────────────── */
  const handleVote = async (rid) => {
    if (!userName) return;
    const nv = {};
    for (const [id, vs] of Object.entries(votes)) {
      const f = vs.filter(v => v !== userName);
      if (f.length) nv[id] = f;
    }
    if (rid !== myVote) nv[rid] = [...(nv[rid] ?? []), userName];
    setVotes(nv);
    await window.storage.set(`votes:${TODAY}`, JSON.stringify(nv), true);
  };

  /* ── contesto ──────────────────────────────────────────────────── */
  const toggleCtx = async (key) => {
    const nc = { ...ctx, [key]: !ctx[key] };
    setCtx(nc);
    await window.storage.set(`ctx:${TODAY}`, JSON.stringify(nc), true);
  };

  /* ── segna visitato + reset voti ───────────────────────────────── */
  const markVisited = async (id) => {
    if (pendingVisit === id) {
      const nlv = { ...lastVisits, [id]: TODAY };
      setLastVisits(nlv);
      await window.storage.set("lastvisits", JSON.stringify(nlv), true);
      // reset voti del giorno
      setVotes({});
      await window.storage.set(`votes:${TODAY}`, JSON.stringify({}), true);
      setPendingVisit(null);
    } else {
      setPendingVisit(id);
      setTimeout(() => setPendingVisit(p => p === id ? null : p), 3500);
    }
  };

  /* ── aggiungi ristorante ───────────────────────────────────────── */
  const addRestaurant = async () => {
    if (!newR.name.trim() || !newR.distance || !newR.price) return;
    const r = {
      id: `r${Date.now()}`,
      name:     newR.name.trim(),
      distance: parseInt(newR.distance),
      hasAC:    newR.hasAC,
      speed:    parseInt(newR.speed) || 3,
      price:    parseInt(newR.price),
      quality:  parseInt(newR.quality) || 3,
    };
    const updated = [...restaurants, r];
    setRestaurants(updated);
    await window.storage.set("restaurants", JSON.stringify(updated), true);
    setNewR({ name:"", distance:"", hasAC:false, speed:3, price:"", quality:3 });
    setShowAdd(false);
  };

  /* ── score ─────────────────────────────────────────────────────── */
  const scored = restaurants.map(r => {
    const raw     = (votes[r.id] ?? []).length;
    const voters  = votes[r.id] ?? [];
    const { coeff, days } = computeCoeff(r, ctx, lastVisits);
    const score   = raw * coeff;
    const reasons = coeffReasons(r, ctx, days);
    return { ...r, raw, voters, coeff, score, days, reasons };
  }).sort((a,b) => b.score - a.score || b.raw - a.raw);

  const winner     = scored[0]?.score > 0 ? scored[0] : null;
  const totalVotes = Object.values(votes).reduce((s,v) => s+v.length, 0);

  const lvLabel = (days) => {
    if (days === null) return { t:"Mai visitato", c:"#7C3AED" };
    if (days === 0)    return { t:"Oggi",         c:C.primary };
    if (days === 1)    return { t:"Ieri",         c:C.amber };
    if (days <= 7)     return { t:`${days}g fa`,  c:C.amber };
    return             { t:`${days}g fa`,  c:C.green };
  };

  const S = {
    card: { background:C.card, borderRadius:14, padding:"14px 16px",
            boxShadow:"0 1px 4px rgba(0,0,0,0.07)", marginBottom:8 },
    chip: { fontSize:11, padding:"2px 7px", borderRadius:20,
            background:C.chip, color:C.sub, display:"inline-block" },
    btn:  { cursor:"pointer", border:"none", borderRadius:8, fontWeight:700, fontSize:13 },
  };

  /* ── LOADING ───────────────────────────────────────────────────── */
  if (phase === "loading") return (
    <div style={{display:"flex",alignItems:"center",justifyContent:"center",
                 height:"100vh",background:C.bg,fontFamily:"system-ui"}}>
      <div style={{textAlign:"center"}}>
        <div style={{fontSize:48,marginBottom:8}}>🍽️</div>
        <p style={{color:C.muted,margin:0}}>Un secondo…</p>
      </div>
    </div>
  );

  /* ── NOME ──────────────────────────────────────────────────────── */
  if (phase === "name") return (
    <div style={{display:"flex",flexDirection:"column",alignItems:"center",
                 justifyContent:"center",height:"100vh",gap:24,
                 fontFamily:"system-ui",background:C.bg,padding:"0 24px"}}>
      <div style={{textAlign:"center"}}>
        <div style={{fontSize:56,marginBottom:4}}>🍽️</div>
        <h1 style={{margin:0,fontSize:28,fontWeight:900,color:C.text,letterSpacing:"-0.5px"}}>
          LunchVote
        </h1>
        <p style={{color:C.muted,margin:"6px 0 0 0",fontSize:15}}>Dove si mangia oggi?</p>
      </div>
      <div style={{width:"100%",maxWidth:300,display:"flex",flexDirection:"column",gap:10}}>
        <input
          value={nameInput}
          onChange={e => setNameInput(e.target.value)}
          onKeyDown={e => e.key==="Enter" && nameInput.trim() &&
            (() => { setUserName(nameInput.trim()); setPhase("main"); })()}
          placeholder="Come ti chiami?"
          style={{padding:"13px 16px",borderRadius:10,border:`2px solid ${C.border}`,
                  fontSize:16,outline:"none",textAlign:"center",
                  fontFamily:"system-ui",background:"white",color:C.text}}
          autoFocus
        />
        <button
          onClick={() => { if(nameInput.trim()){ setUserName(nameInput.trim()); setPhase("main"); }}}
          style={{...S.btn,padding:"13px",background:C.primary,color:"white",
                  fontSize:15,boxShadow:"0 4px 14px rgba(192,57,43,0.35)"}}>
          Entra →
        </button>
      </div>
    </div>
  );

  /* ── MAIN ──────────────────────────────────────────────────────── */
  return (
    <div style={{fontFamily:"system-ui",maxWidth:600,margin:"0 auto",
                 padding:"12px 12px 40px",background:C.bg,minHeight:"100vh"}}>

      {/* HEADER */}
      <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",marginBottom:12}}>
        <div>
          <h1 style={{margin:0,fontSize:20,fontWeight:900,color:C.text,letterSpacing:"-0.3px"}}>
            🍽️ LunchVote
          </h1>
          <span style={{fontSize:12,color:C.muted,textTransform:"capitalize"}}>
            {new Date().toLocaleDateString("it-IT",{weekday:"long",day:"numeric",month:"long"})}
          </span>
        </div>
        <div style={{display:"flex",alignItems:"center",gap:6}}>
          {lastSync && (
            <span style={{fontSize:11,color:C.muted}}>
              ⟳ {lastSync.toLocaleTimeString("it-IT",{hour:"2-digit",minute:"2-digit",second:"2-digit"})}
            </span>
          )}
          <div style={{background:C.primary,color:"white",borderRadius:20,
                       padding:"4px 12px",fontSize:13,fontWeight:700}}>
            👤 {userName}
          </div>
        </div>
      </div>

      {/* WINNER BANNER */}
      {winner && (
        <div style={{background:"linear-gradient(135deg,#FEF3C7,#FDE68A)",
                     borderRadius:14,padding:"12px 16px",marginBottom:10,
                     border:"2px solid #F59E0B",
                     display:"flex",alignItems:"center",justifyContent:"space-between"}}>
          <div>
            <div style={{fontSize:11,fontWeight:700,color:C.amber,
                         textTransform:"uppercase",letterSpacing:"0.08em",marginBottom:2}}>
              🏆 In testa
            </div>
            <div style={{fontSize:18,fontWeight:900,color:"#78350F"}}>{winner.name}</div>
            <div style={{fontSize:12,color:C.amber}}>
              {winner.raw} {winner.raw===1?"voto":"voti"} · punteggio {winner.score.toFixed(1)}
            </div>
          </div>
          <div style={{fontSize:36,fontWeight:900,color:"#B45309",lineHeight:1}}>
            {winner.score.toFixed(1)}
          </div>
        </div>
      )}

      {/* CONDIZIONI OGGI */}
      <div style={{...S.card,marginBottom:10}}>
        <div style={{fontSize:11,fontWeight:700,color:C.muted,textTransform:"uppercase",
                     letterSpacing:"0.07em",marginBottom:8}}>
          Condizioni oggi
        </div>
        <div style={{display:"flex",gap:8}}>
          {[
            { key:"rain",   emoji:"🌧️", label:"Piove"           },
            { key:"hot",    emoji:"☀️",  label:"Fa caldo"        },
            { key:"fretta", emoji:"⏱️",  label:"Siamo di fretta" },
          ].map(({key,emoji,label}) => (
            <button key={key} onClick={() => toggleCtx(key)}
              style={{flex:1,padding:"9px 4px",borderRadius:10,cursor:"pointer",
                      fontWeight:700,fontSize:12,lineHeight:1.4,transition:"all 0.15s",
                      border:`2px solid ${ctx[key] ? C.primary : C.border}`,
                      background:ctx[key] ? "#FEF2F2" : "white",
                      color:ctx[key] ? C.primary : C.muted}}>
              {emoji}<br/>{label}
            </button>
          ))}
        </div>
        {(ctx.rain || ctx.hot || ctx.fretta) && (
          <p style={{margin:"8px 0 0",fontSize:12,color:C.sub,lineHeight:1.6}}>
            {(ctx.rain || ctx.hot) && "💡 La distanza influenza il punteggio"}
            {ctx.hot && " · ❄️ AC dà +10%"}
            {ctx.fretta && (ctx.rain || ctx.hot) && <br/>}
            {ctx.fretta && "⏱️ La velocità del servizio influenza il punteggio"}
          </p>
        )}
      </div>

      {/* STAT BAR */}
      <div style={{display:"flex",gap:8,marginBottom:10}}>
        <div style={{...S.card,flex:1,textAlign:"center",margin:0,padding:"10px 0"}}>
          <div style={{fontSize:22,fontWeight:900,color:C.primary}}>{totalVotes}</div>
          <div style={{fontSize:11,color:C.muted}}>voti oggi</div>
        </div>
        <div style={{...S.card,flex:1,textAlign:"center",margin:0,padding:"10px 0"}}>
          <div style={{fontSize:22,fontWeight:900,color:"#7C3AED"}}>{restaurants.length}</div>
          <div style={{fontSize:11,color:C.muted}}>posti</div>
        </div>
        {myVote && (
          <div style={{...S.card,flex:2,textAlign:"center",margin:0,padding:"10px 12px",
                       background:"#F0FDF4",border:"1px solid #BBF7D0"}}>
            <div style={{fontSize:12,fontWeight:700,color:C.green}}>✓ Hai votato</div>
            <div style={{fontSize:12,color:C.sub,fontWeight:600,marginTop:2}}>
              {restaurants.find(r=>r.id===myVote)?.name}
            </div>
          </div>
        )}
      </div>

      {/* RISTORANTI */}
      {scored.map((r, i) => {
        const isWin     = r.id === winner?.id;
        const isMe      = myVote === r.id;
        const lv        = lvLabel(r.days);
        const isPending = pendingVisit === r.id;
        const isExp     = expandedId === r.id;
        const spd       = r.speed   ?? 3;
        const qty       = r.quality ?? 3;
        const prc       = r.price   ?? 12;

        const priceColor = prc <= 12 ? C.green : prc <= 16 ? C.sub : C.primary;
        const priceBg    = prc <= 12 ? "#F0FDF4" : prc <= 16 ? C.chip : "#FEF2F2";

        return (
          <div key={r.id} style={{
            ...S.card,
            background: isWin ? "linear-gradient(135deg,#FFFBEB,#FFFFFF)" : C.card,
            border: isWin ? `2px solid #F59E0B` : isMe ? `2px solid ${C.primary}` : "2px solid transparent",
            opacity: r.days !== null && r.days <= 1 ? 0.65 : 1,
            transition:"all 0.2s",
          }}>
            <div style={{display:"flex",alignItems:"flex-start",gap:10}}>

              {/* rank */}
              <div style={{
                width:28,height:28,borderRadius:"50%",flexShrink:0,marginTop:2,
                display:"flex",alignItems:"center",justifyContent:"center",
                background: i<3 && r.score>0 ? "#FEF9EC" : "#F3F4F6",
                fontSize:   i<3 && r.score>0 ? 16 : 11,
                fontWeight: 700,
                color:      i<3 && r.score>0 ? rankColors[i] : C.muted,
              }}>
                {i<3 && r.score>0 ? rankEmoji[i] : `#${i+1}`}
              </div>

              {/* info */}
              <div style={{flex:1,minWidth:0}}>
                <div style={{fontWeight:800,fontSize:15,color:C.text,marginBottom:4,
                             whiteSpace:"nowrap",overflow:"hidden",textOverflow:"ellipsis"}}>
                  {r.name}
                </div>

                {/* badge riga 1: distanza, ultima visita, AC */}
                <div style={{display:"flex",flexWrap:"wrap",gap:4,marginBottom:4}}>
                  <span style={{...S.chip}}>🚶 {r.distance} min</span>
                  <span style={{...S.chip,background:lv.c+"18",color:lv.c}}>🕐 {lv.t}</span>
                  {r.hasAC && ctx.hot && (
                    <span style={{...S.chip,background:"#EFF6FF",color:"#1D4ED8"}}>❄️ AC</span>
                  )}
                  {r.hasAC && !ctx.hot && (
                    <span style={{...S.chip,background:"#F8FAFC",color:"#94A3B8"}}>❄️ AC</span>
                  )}
                </div>

                {/* badge riga 2: velocità, qualità, prezzo */}
                <div style={{display:"flex",flexWrap:"wrap",gap:4,marginBottom:6}}>
                  <span style={{
                    ...S.chip, fontFamily:"monospace", letterSpacing:1,
                    background: spd>=4 ? "#F0FDF4" : spd<=2 ? "#FEF2F2" : C.chip,
                    color:      spd>=4 ? C.green   : spd<=2 ? C.primary  : C.sub,
                  }} title={`Velocità servizio: ${spd}/5`}>
                    {speedLabel(spd)}
                  </span>
                  <span style={{
                    ...S.chip, fontFamily:"monospace", letterSpacing:1,
                    background: qty>=4 ? "#FEFCE8" : qty<=2 ? "#FEF2F2" : C.chip,
                    color:      qty>=4 ? "#854D0E" : qty<=2 ? C.primary  : C.sub,
                  }} title={`Qualità cibo: ${qty}/5`}>
                    {qualityLabel(qty)}
                  </span>
                  <span style={{...S.chip, background:priceBg, color:priceColor, fontWeight:700}}>
                    💰 €{prc}
                  </span>
                </div>

                {/* votanti */}
                {r.voters.length > 0 && (
                  <div style={{display:"flex",flexWrap:"wrap",gap:3,marginBottom:4}}>
                    {r.voters.map((v,j) => (
                      <span key={j} style={{
                        fontSize:11,padding:"2px 7px",borderRadius:20,
                        background: v===userName ? "#FEF2F2" : "#F3F4F6",
                        color:      v===userName ? C.primary  : C.sub,
                        fontWeight: v===userName ? 700 : 400,
                      }}>{v}</span>
                    ))}
                  </div>
                )}

                {/* reasons */}
                {r.reasons.length > 0 && (
                  <button onClick={()=>setExpandedId(isExp?null:r.id)}
                    style={{...S.btn,background:"none",color:C.muted,padding:"2px 0",
                            fontSize:11,fontWeight:600,textDecoration:"underline",
                            textUnderlineOffset:2}}>
                    {isExp ? "▲ meno info" : "▼ perché questo punteggio?"}
                  </button>
                )}
                {isExp && (
                  <div style={{display:"flex",flexWrap:"wrap",gap:4,marginTop:6}}>
                    {r.reasons.map((rr,j) => (
                      <span key={j} style={{...S.chip,fontSize:10}}>{rr}</span>
                    ))}
                  </div>
                )}
              </div>

              {/* score + azioni */}
              <div style={{display:"flex",flexDirection:"column",
                           alignItems:"flex-end",gap:6,flexShrink:0}}>
                <div style={{textAlign:"right"}}>
                  <div style={{fontSize:28,fontWeight:900,lineHeight:1,
                               color: isWin&&r.score>0 ? "#B45309" : C.text}}>
                    {r.score.toFixed(1)}
                  </div>
                  <div style={{fontSize:10,color:C.muted,marginTop:1}}>
                    {r.raw}v × {r.coeff.toFixed(2)}
                  </div>
                </div>
                <button onClick={() => handleVote(r.id)}
                  style={{...S.btn,padding:"6px 12px",
                    background: isMe ? C.primary : "white",
                    color:      isMe ? "white"   : C.text,
                    border:     isMe ? "none" : `2px solid ${C.border}`,
                    fontSize:13}}>
                  {isMe ? "✓ Votato" : "Vota"}
                </button>
                <button onClick={() => markVisited(r.id)}
                  style={{...S.btn,padding:"4px 8px",fontSize:10,
                    background: isPending ? "#FEF2F2" : "transparent",
                    color:      isPending ? C.primary  : C.muted,
                    border:`1px solid ${isPending ? C.primary : C.border}`}}>
                  {isPending ? "Conferma? ✓" : "📍 siamo andati qui"}
                </button>
              </div>
            </div>
          </div>
        );
      })}

      {/* AGGIUNGI RISTORANTE */}
      {showAdd ? (
        <div style={{...S.card}}>
          <div style={{fontWeight:700,fontSize:14,color:C.text,marginBottom:12}}>Nuovo posto</div>
          <div style={{display:"flex",flexDirection:"column",gap:10}}>

            <input value={newR.name}
              onChange={e=>setNewR(p=>({...p,name:e.target.value}))}
              placeholder="Nome del posto"
              style={{padding:"10px 12px",borderRadius:8,border:`1px solid ${C.border}`,
                      fontSize:14,fontFamily:"system-ui",outline:"none"}}/>

            <div style={{display:"flex",gap:8}}>
              <input value={newR.distance} type="number"
                onChange={e=>setNewR(p=>({...p,distance:e.target.value}))}
                placeholder="Distanza (min)"
                style={{flex:1,padding:"10px 12px",borderRadius:8,border:`1px solid ${C.border}`,
                        fontSize:14,fontFamily:"system-ui",outline:"none"}}/>
              <input value={newR.price} type="number"
                onChange={e=>setNewR(p=>({...p,price:e.target.value}))}
                placeholder="Scontrino (€)"
                style={{flex:1,padding:"10px 12px",borderRadius:8,border:`1px solid ${C.border}`,
                        fontSize:14,fontFamily:"system-ui",outline:"none"}}/>
            </div>

            {/* qualità */}
            <div>
              <div style={{fontSize:12,color:C.sub,marginBottom:6,fontWeight:600}}>
                ⭐ Qualità del cibo
              </div>
              <div style={{display:"flex",gap:6}}>
                {[1,2,3,4,5].map(v => (
                  <button key={v} onClick={()=>setNewR(p=>({...p,quality:v}))}
                    style={{flex:1,padding:"8px 0",borderRadius:8,cursor:"pointer",
                            fontWeight:700,fontSize:13,
                            border:`2px solid ${newR.quality===v ? "#854D0E" : C.border}`,
                            background: newR.quality===v ? "#FEFCE8" : "white",
                            color:      newR.quality===v ? "#854D0E" : C.muted}}>
                    {v}
                  </button>
                ))}
              </div>
              <div style={{display:"flex",justifyContent:"space-between",
                           fontSize:10,color:C.muted,marginTop:3,padding:"0 2px"}}>
                <span>scarso</span><span>eccellente</span>
              </div>
            </div>

            {/* velocità */}
            <div>
              <div style={{fontSize:12,color:C.sub,marginBottom:6,fontWeight:600}}>
                ⚡ Velocità del servizio
              </div>
              <div style={{display:"flex",gap:6}}>
                {[1,2,3,4,5].map(v => (
                  <button key={v} onClick={()=>setNewR(p=>({...p,speed:v}))}
                    style={{flex:1,padding:"8px 0",borderRadius:8,cursor:"pointer",
                            fontWeight:700,fontSize:13,
                            border:`2px solid ${newR.speed===v ? C.primary : C.border}`,
                            background: newR.speed===v ? "#FEF2F2" : "white",
                            color:      newR.speed===v ? C.primary  : C.muted}}>
                    {v}
                  </button>
                ))}
              </div>
              <div style={{display:"flex",justifyContent:"space-between",
                           fontSize:10,color:C.muted,marginTop:3,padding:"0 2px"}}>
                <span>lento</span><span>veloce</span>
              </div>
            </div>

            {/* AC */}
            <label style={{display:"flex",alignItems:"center",gap:6,fontSize:13,
                           cursor:"pointer",userSelect:"none",color:C.sub}}>
              <input type="checkbox" checked={newR.hasAC}
                onChange={e=>setNewR(p=>({...p,hasAC:e.target.checked}))}/>
              ❄️ Aria condizionata (bonus solo se fa caldo)
            </label>

            <div style={{display:"flex",gap:8,marginTop:2}}>
              <button onClick={addRestaurant}
                style={{...S.btn,flex:1,padding:"10px",background:C.primary,color:"white"}}>
                Aggiungi
              </button>
              <button onClick={()=>setShowAdd(false)}
                style={{...S.btn,flex:1,padding:"10px",background:C.chip,color:C.sub}}>
                Annulla
              </button>
            </div>
          </div>
        </div>
      ) : (
        <button onClick={()=>setShowAdd(true)}
          style={{...S.btn,width:"100%",padding:"13px",
                  background:"transparent",color:C.muted,
                  border:`2px dashed ${C.border}`,borderRadius:14,
                  fontSize:14,marginBottom:8}}>
          + Aggiungi posto
        </button>
      )}

      <p style={{textAlign:"center",color:C.muted,fontSize:11,margin:"12px 0 0"}}>
        🔄 Aggiornamento ogni 4s · I voti si azzerano ogni giorno a mezzanotte
      </p>
    </div>
  );
}
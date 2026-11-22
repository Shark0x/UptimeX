import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { LogoUptimeXNav, MarcaUptimeX } from '../components/LogoUptimeX';
import '../styles/quem-somos.css';
import { COR, PINOS, RADAR } from './sobre/dados';

const semMovimento = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * Scroll: [data-revelar] entra uma vez ao cruzar a viewport; [data-progresso] recebe
 * --p (0 → 1) enquanto atravessa a tela, para efeitos contínuos no CSS.
 */
function useAnimacaoScroll() {
  const raiz = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = raiz.current;
    if (!el || semMovimento()) return;
    el.classList.add('qs-anim');

    const observador = new IntersectionObserver(
      (entradas) => {
        for (const e of entradas) {
          if (e.isIntersecting) {
            e.target.classList.add('is-visivel');
            observador.unobserve(e.target);
          }
        }
      },
      { rootMargin: '0px 0px -12% 0px', threshold: 0.15 },
    );
    el.querySelectorAll('[data-revelar]').forEach((n) => observador.observe(n));

    const continuos = Array.from(el.querySelectorAll<HTMLElement>('[data-progresso]'));
    let quadro = 0;
    const atualizar = () => {
      quadro = 0;
      const vh = window.innerHeight;
      for (const n of continuos) {
        const r = n.getBoundingClientRect();
        const p = Math.min(1, Math.max(0, (vh - r.top) / (vh * 0.85)));
        n.style.setProperty('--p', p.toFixed(3));
      }
      el.classList.toggle('qs-rolou', window.scrollY > 24);
    };
    const agendar = () => {
      if (!quadro) quadro = requestAnimationFrame(atualizar);
    };
    atualizar();
    window.addEventListener('scroll', agendar, { passive: true });
    window.addEventListener('resize', agendar);
    return () => {
      observador.disconnect();
      cancelAnimationFrame(quadro);
      window.removeEventListener('scroll', agendar);
      window.removeEventListener('resize', agendar);
    };
  }, []);

  return raiz;
}

const atraso = (i: number) => ({ '--i': i }) as CSSProperties;
const limitar = (v: number) => Math.min(1, Math.max(0, v));
const suave = (t: number) => t * t * (3 - 2 * t);

function useRelogio() {
  const [agora, setAgora] = useState(() => new Date());
  useEffect(() => {
    const id = window.setInterval(() => setAgora(new Date()), 1000);
    return () => window.clearInterval(id);
  }, []);
  return agora.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

/** Monta a marca só quando entra na tela, para a sequência de entrada rodar ali. */
function MarcaAoAparecer({ largura }: { largura: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const [visivel, setVisivel] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const obs = new IntersectionObserver(
      ([e]) => {
        if (e.isIntersecting) {
          setVisivel(true);
          obs.disconnect();
        }
      },
      { threshold: 0.4 },
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, []);

  return (
    <div ref={ref} className="qs-marca" style={{ minHeight: (largura / 240) * 140 }}>
      {visivel && <MarcaUptimeX largura={largura} animada={!semMovimento()} />}
    </div>
  );
}

/** Screenshot real quando existir em /public/sobre; senão, a réplica em código. */
function Quadro({ src, alt, barra, children }: { src: string; alt: string; barra: string; children: ReactNode }) {
  const [falhou, setFalhou] = useState(false);
  return (
    <div className="qs-frame">
      {falhou ? (
        <>
          <div className="qs-frame-bar">
            <span>{barra}</span>
            <span className="qs-demo">demonstração · dados fictícios</span>
          </div>
          {children}
        </>
      ) : (
        <img src={src} alt={alt} onError={() => setFalhou(true)} decoding="async" />
      )}
    </div>
  );
}

function MockComando() {
  return (
    <div className="qs-mock">
      <div>
        <p className="qs-verdict-n">2</p>
        <p className="qs-verdict-t">empresas em queda agora</p>
        <div className="qs-fleet" aria-hidden>
          <span style={{ flex: 44, background: COR.online }} />
          <span style={{ flex: 3, background: COR.warn }} />
          <span style={{ flex: 2, background: COR.offline }} />
        </div>
        <div className="qs-legend">
          <p><b>44</b>no ar</p>
          <p><b>3</b>atenção</p>
          <p><b>2</b>em queda</p>
        </div>
      </div>
      <div>
        <p className="qs-radar-title">
          <span>Radar de empresas</span>
          <span>falhas no topo</span>
        </p>
        <ul>
          {RADAR.map((r) => (
            <li key={r.nome} className={`qs-row ${r.st === 'offline' ? 'is-off' : ''}`}>
              <i style={{ background: COR[r.st] }} />
              <span>{r.nome}</span>
              <small>{r.info}</small>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}


/** Conteúdo da TV: vídeo real → screenshot → réplica do Mapa TV. */
function TelaTV({ children }: { children: ReactNode }) {
  const [fonte, setFonte] = useState<'video' | 'imagem' | 'replica'>('video');
  const [videoPronto, setVideoPronto] = useState(false);

  if (fonte === 'replica') return <>{children}</>;
  if (fonte === 'imagem') {
    return <img className="qs-tv-midia" src="/sobre/mapa.png" alt="" onError={() => setFonte('replica')} />;
  }
  return (
    <>
      {!videoPronto && children}
      <video
        className="qs-tv-midia"
        src="/sobre/demo.mp4"
        muted
        loop
        playsInline
        autoPlay
        preload="auto"
        onLoadedData={() => setVideoPronto(true)}
        onError={() => setFonte('imagem')}
        style={videoPronto ? undefined : { display: 'none' }}
      />
    </>
  );
}

function MockMapaTV({ relogio }: { relogio: string }) {
  return (
    <div className="qs-tvui" aria-hidden>
      <div className="qs-tvui-topo">
        <LogoUptimeXNav />
        <div className="qs-tvui-veredito">
          <span>Mapa · Suporte</span>
          <strong>2 empresas em queda</strong>
        </div>
        <div className="qs-tvui-placar">
          <p><b style={{ color: COR.online }}>44</b>no ar</p>
          <p><b style={{ color: COR.warn }}>3</b>atenção</p>
          <p><b style={{ color: COR.offline }}>2</b>em queda</p>
          <p className="qs-tvui-hora">{relogio}</p>
        </div>
      </div>
      <div className="qs-tvui-mapa">
        {PINOS.map((p, i) => (
          <span key={i}>
            <span
              className={`qs-pin ${p.st === 'offline' ? 'is-off' : ''}`}
              style={{ left: `${p.x}%`, top: `${p.y}%`, background: COR[p.st], ...atraso(i) }}
            />
            {p.rotulo && (
              <span className="qs-pin-label" style={{ left: `${p.x}%`, top: `${p.y}%` }}>
                {p.rotulo}
              </span>
            )}
          </span>
        ))}
        <div className="qs-tvui-radar">
          <p className="qs-radar-title"><span>Radar de empresas</span><span>2 off · 44 on</span></p>
          <ul>
            {RADAR.map((r) => (
              <li key={r.nome} className={`qs-row ${r.st === 'offline' ? 'is-off' : ''}`}>
                <i style={{ background: COR[r.st] }} />
                <span>{r.nome}</span>
                <small>{r.info}</small>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}


type Ponto = [number, number];

/** Cantos da tela verde em /sobre/noc.jpg (fração da foto): topo-esq, topo-dir, base-dir, base-esq. */
const CANTOS: Ponto[] = [[0.2836, 0.1486], [0.7453, 0.0819], [0.7469, 0.6236], [0.2883, 0.6014]];
const INTERNA = { x0: 0.2883, x1: 0.7453, y0: 0.1486, y1: 0.6014 };
const RAZAO_FOTO = 16 / 9;

/** matrix3d que leva o retângulo w×h (origem 0 0) ao quadrilátero q. */
function homografia(w: number, h: number, q: Ponto[]) {
  const [[x0, y0], [x1, y1], [x2, y2], [x3, y3]] = q;
  const dx1 = x1 - x2, dx2 = x3 - x2, dx3 = x0 - x1 + x2 - x3;
  const dy1 = y1 - y2, dy2 = y3 - y2, dy3 = y0 - y1 + y2 - y3;
  const det = dx1 * dy2 - dx2 * dy1 || 1e-9;
  const g = (dx3 * dy2 - dx2 * dy3) / det;
  const k = (dx1 * dy3 - dx3 * dy1) / det;
  const m = [
    (x1 - x0 + g * x1) / w, (y1 - y0 + g * y1) / w, 0, g / w,
    (x3 - x0 + k * x3) / h, (y3 - y0 + k * y3) / h, 0, k / h,
    0, 0, 1, 0,
    x0, y0, 0, 1,
  ];
  return `matrix3d(${m.map((v) => +v.toFixed(9)).join(',')})`;
}

/**
 * Abertura: foto de um NOC com a TV na parede; o Mapa TV é projetado na tela da foto.
 * Rolar aproxima a câmera e "endireita" a tela até ela cobrir a viewport e virar o site.
 * A interface é desenhada no tamanho final, para continuar nítida no fim do zoom.
 */
function AberturaTV() {
  const secao = useRef<HTMLElement>(null);
  const cena = useRef<HTMLDivElement>(null);
  const tela = useRef<HTMLDivElement>(null);
  const relogio = useRelogio();
  useEffect(() => {
    const el = secao.current;
    const foto = cena.current;
    const vidro = tela.current;
    if (!el || !foto || !vidro) return;
    const estatico = semMovimento();
    if (estatico) el.classList.add('is-estatico');

    let quadro = 0;
    let g = { vw: 0, vh: 0, W: 0, H: 0, cx: 0, cy: 0, ox: 0, oy: 0, S1: 1, Lw: 0, Lh: 0 };

    const medir = () => {
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const larguraTela = INTERNA.x1 - INTERNA.x0;
      const W = Math.min(Math.max(vw, vh * RAZAO_FOTO), (vw * 0.94) / larguraTela);
      const H = W / RAZAO_FOTO;
      const cx = ((INTERNA.x0 + INTERNA.x1) / 2) * W;
      const cy = ((INTERNA.y0 + INTERNA.y1) / 2) * H;
      const prender = (o: number, tam: number, v: number) => (tam >= v ? Math.min(0, Math.max(v - tam, o)) : o);
      const ox = prender(vw / 2 - cx, W, vw);
      const oy = prender(vh * (vw < 700 ? 0.4 : 0.45) - cy, H, vh);
      const S1 = 1.06 * Math.max(vw / (larguraTela * W), vh / ((INTERNA.y1 - INTERNA.y0) * H));
      const Lw = Math.max(vw, vh * RAZAO_FOTO);
      const Lh = Lw / RAZAO_FOTO;
      foto.style.width = `${W}px`;
      foto.style.height = `${H}px`;
      vidro.style.width = `${Lw}px`;
      vidro.style.height = `${Lh}px`;
      g = { vw, vh, W, H, cx, cy, ox, oy, S1, Lw, Lh };
    };

    const pintar = (z: number) => {
      const { vw, vh, W, H, cx, cy, ox, oy, S1, Lw, Lh } = g;
      const S = Math.pow(S1, z);
      const px = ox + cx + (vw / 2 - ox - cx) * z;
      const py = oy + cy + (vh / 2 - oy - cy) * z;
      const tx = px - S * cx;
      const ty = py - S * cy;
      foto.style.transform = `translate3d(${tx}px, ${ty}px, 0) scale(${S})`;

      const projetado = CANTOS.map(([u, v]): Ponto => {
        const x = cx + (u * W - cx) * 1.014;
        const y = cy + (v * H - cy) * 1.024;
        return [tx + S * x, ty + S * y];
      });
      const l = vw / 2 - Lw / 2;
      const t = vh / 2 - Lh / 2;
      const alvo: Ponto[] = [[l, t], [l + Lw, t], [l + Lw, t + Lh], [l, t + Lh]];
      const k = suave(limitar((z - 0.25) / 0.75));
      const q = projetado.map(([x, y], i): Ponto => [x + (alvo[i][0] - x) * k, y + (alvo[i][1] - y) * k]);
      vidro.style.transform = homografia(Lw, Lh, q);
    };

    const atualizar = () => {
      quadro = 0;
      if (estatico) {
        pintar(0);
        return;
      }
      const r = el.getBoundingClientRect();
      const curso = Math.max(1, r.height - window.innerHeight);
      const p = limitar(-r.top / curso);
      const z = suave(limitar(p / 0.72));
      pintar(z);
      el.style.setProperty('--sala', (1 - limitar(z / 0.25)).toFixed(3));
      el.style.setProperty('--foto', (1 - limitar((z - 0.55) / 0.4)).toFixed(3));
      const copia = limitar((p - 0.74) / 0.14);
      el.style.setProperty('--copia', copia.toFixed(3));
      el.classList.toggle('is-dentro', copia > 0.5);
    };
    const agendar = () => {
      if (!quadro) quadro = requestAnimationFrame(atualizar);
    };
    const redimensionar = () => {
      medir();
      agendar();
    };
    medir();
    atualizar();
    el.classList.add('is-pronto');
    if (!estatico) window.addEventListener('scroll', agendar, { passive: true });
    window.addEventListener('resize', redimensionar);
    return () => {
      cancelAnimationFrame(quadro);
      window.removeEventListener('scroll', agendar);
      window.removeEventListener('resize', redimensionar);
    };
  }, []);

  return (
    <section ref={secao} id="topo" className="qs-tv" aria-labelledby="qs-titulo">
      <div className="qs-tv-palco">
        <div ref={cena} className="qs-tv-cena" aria-hidden>
          <img className="qs-tv-foto" src="/sobre/noc.jpg" alt="" decoding="async" />
          <div className="qs-tv-alerta">
            <span className="qs-tv-respingo" />
            <svg className="qs-tv-halo" viewBox="0 0 1 1" preserveAspectRatio="none">
              <polygon points={CANTOS.map(([x, y]) => `${x},${y}`).join(' ')} />
            </svg>
          </div>
        </div>

        <div className="qs-tv-ambiente" aria-hidden>
          <span className="qs-tv-brilho" />
          <span className="qs-tv-sombra" />
          <span className="qs-tv-grao" />
        </div>

        <div ref={tela} className="qs-tv-tela" aria-hidden>
          <div className="qs-tv-conteudo">
            <TelaTV>
              <MockMapaTV relogio={relogio} />
            </TelaTV>
          </div>
          <span className="qs-tv-varredura" />
          <div className="qs-tv-vidro" />
        </div>

        <div className="qs-tv-legenda">
          <div className="qs-wrap">
            <p className="qs-tv-frase">
              <span>Toda madrugada,</span> <span>alguém precisa olhar para esta tela.</span>
            </p>
            <div className="qs-tv-meta" aria-hidden>
              <span>©2026</span>
              <span>(UTC−3)</span>
              <span>{relogio}</span>
              <span>Role para entrar ↓</span>
            </div>
          </div>
        </div>

        <div className="qs-tv-hero">
          <div className="qs-wrap">
            <div className="qs-hero-copy">
              <span className="qs-eyebrow">Central de operações de rede</span>
              <h1 id="qs-titulo" className="qs-display">Sua rede inteira, numa tela só.</h1>
              <p className="qs-lede">
                O uptimeX vigia os enlaces de todas as empresas que você atende e mostra, ao vivo,
                quem caiu, quem está lento e desde quando.
              </p>
              <div className="qs-ctas">
                <a href="#contato" className="qs-btn qs-btn-fill">Falar com a SHARKP</a>
                <a href="#plataforma" className="qs-btn qs-btn-ghost">Conhecer a plataforma</a>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

function Icone({ d }: { d: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d={d} />
    </svg>
  );
}

const CADEADO = 'M6 11V8a6 6 0 0 1 12 0v3M5 11h14v10H5zM12 15v2';

/* Canal comercial ainda não definido: preencher (WhatsApp, e-mail ou site) antes de publicar. */
const CONTATO_URL = '';

/** Benefício primeiro; o termo técnico vem embaixo, para quem quiser conferir. */
function Provas({ itens }: { itens: { titulo: string; tecnico: string }[] }) {
  return (
    <ul className="qs-provas">
      {itens.map((p, i) => (
        <li key={p.titulo} data-revelar style={atraso(i)}>
          <strong>{p.titulo}</strong>
          <span>{p.tecnico}</span>
        </li>
      ))}
    </ul>
  );
}

const MONITORA = [
  { titulo: 'Sabe que caiu, não acha que caiu.', tecnico: 'ping contínuo · latência e perda · limiar por enlace' },
  { titulo: 'Enxerga dentro do equipamento.', tecnico: 'SNMP v2c e v3 · interfaces, CPU e tráfego' },
  { titulo: 'Mostra onde está o problema.', tecnico: 'topologia por empresa · links dedicados' },
];

const CONFIA = [
  { titulo: 'Ninguém vê a rede do vizinho.', tecnico: 'Row-Level Security no PostgreSQL' },
  { titulo: 'Cada um mexe só no que deve.', tecnico: 'administrador · operador · visualizador' },
  { titulo: 'Fica registrado quem mudou o quê.', tecnico: 'trilha de auditoria' },
  { titulo: 'Login difícil de roubar.', tecnico: 'cookies HttpOnly · CSRF · limite de tentativas' },
];

const ALERTAS = [
  { st: 'offline', titulo: 'Transportes Litoral caiu', detalhe: '2 de 3 enlaces sem resposta', hora: '03:12' },
  { st: 'warn', titulo: 'Agro Vale Verde está lento', detalhe: '180 ms · 3% de perda', hora: '03:14' },
  { st: 'online', titulo: 'Transportes Litoral voltou', detalhe: 'ficou fora por 4 min', hora: '03:16' },
  { st: 'resumo', titulo: 'Resumo da madrugada', detalhe: '2 quedas · 1 lentidão · 46 de 49 empresas sem incidente', hora: '07:00' },
] as const;

/** O plantão no Telegram: as mensagens chegam uma a uma quando o chat entra na tela. */
function ChatAlertas() {
  return (
    <figure className="qs-chat" data-revelar>
      <div className="qs-chat-topo">
        <span className="qs-chat-avatar" aria-hidden>
          <MarcaUptimeX largura={22} />
        </span>
        <div>
          <p>uptimeX · Plantão NOC</p>
          <small>bot do Telegram</small>
        </div>
      </div>
      <ol className="qs-chat-msgs">
        {ALERTAS.map((a, i) => (
          <li key={a.hora} className={`qs-msg is-${a.st}`} style={atraso(i)}>
            <p className="qs-msg-titulo">
              {a.st !== 'resumo' && <i style={{ background: COR[a.st] }} aria-hidden />}
              {a.titulo}
            </p>
            <p className="qs-msg-detalhe">{a.detalhe}</p>
            <time>{a.hora}</time>
          </li>
        ))}
      </ol>
      <figcaption>Exemplo de alertas · dados fictícios</figcaption>
    </figure>
  );
}

const VISAO = [
  {
    operador: 'Operador da Transportes Litoral',
    empresa: 'Transportes Litoral',
    itens: [
      { nome: 'Link principal', st: 'offline' },
      { nome: 'Link reserva', st: 'online' },
      { nome: 'Roteador da matriz', st: 'offline' },
    ],
  },
  {
    operador: 'Operador da Clínica Santa Luzia',
    empresa: 'Clínica Santa Luzia',
    itens: [
      { nome: 'Link principal', st: 'offline' },
      { nome: 'Rádio da recepção', st: 'online' },
      { nome: 'Switch do 2º andar', st: 'online' },
    ],
  },
] as const;

/** Duas visões da mesma central: cada operador vê a própria empresa e nada das outras. */
function DiagramaIsolamento() {
  return (
    <figure className="qs-isola" data-revelar>
      {VISAO.map((v, i) => (
        <div key={v.empresa} className="qs-isola-lado">
          <p className="qs-isola-quem">{v.operador}</p>
          <p className="qs-isola-empresa">{v.empresa}</p>
          <ul>
            {v.itens.map((d) => (
              <li key={d.nome}>
                <i style={{ background: COR[d.st] }} aria-hidden />
                {d.nome}
              </li>
            ))}
          </ul>
          <div className="qs-isola-outras" style={atraso(i)}>
            <span>outras 47 empresas</span>
            <span className="qs-isola-tarja" style={{ width: '78%' }} aria-hidden />
            <span className="qs-isola-tarja" style={{ width: '56%' }} aria-hidden />
            <span className="qs-isola-tarja" style={{ width: '66%' }} aria-hidden />
            <span className="qs-isola-bloqueio">
              <Icone d={CADEADO} />
              sem acesso
            </span>
          </div>
        </div>
      ))}
      <figcaption>Mesma central, dois logins · dados fictícios</figcaption>
    </figure>
  );
}

const SECOES = [
  { id: 'plataforma', rotulo: 'Plataforma' },
  { id: 'comando', rotulo: 'Centro de comando' },
  { id: 'seguranca', rotulo: 'Segurança' },
  { id: 'quem-somos', rotulo: 'Quem somos' },
];

function useSecaoAtiva() {
  const [ativa, setAtiva] = useState('');
  useEffect(() => {
    const alvos = [...SECOES.map((s) => s.id), 'topo', 'contato']
      .map((id) => document.getElementById(id))
      .filter((n): n is HTMLElement => !!n);
    const obs = new IntersectionObserver(
      (entradas) => {
        for (const e of entradas) if (e.isIntersecting) setAtiva(e.target.id);
      },
      { rootMargin: '-45% 0px -50% 0px' },
    );
    alvos.forEach((n) => obs.observe(n));
    return () => obs.disconnect();
  }, []);
  return ativa;
}

export function QuemSomos({ autenticado = false, onEntrar }: { autenticado?: boolean; onEntrar: () => void }) {
  const acao = autenticado ? 'Abrir a central' : 'Entrar na central';
  const raiz = useAnimacaoScroll();
  const ativa = useSecaoAtiva();

  return (
    <div ref={raiz} className="quem-somos">
      <nav className="qs-nav" aria-label="Navegação da página">
        <div className="qs-wrap">
          <a href="#topo" className="qs-brand" aria-label="uptimeX — voltar ao topo">
            <LogoUptimeXNav />
          </a>
          <div className="qs-nav-links">
            {SECOES.map((s) => (
              <a key={s.id} href={`#${s.id}`} aria-current={ativa === s.id ? 'location' : undefined}>
                {s.rotulo}
              </a>
            ))}
          </div>
          <div className="qs-nav-right">
            <button type="button" className="qs-nav-entrar" onClick={onEntrar}>{acao}</button>
            <a href="#contato" className="qs-btn qs-btn-fill qs-btn-sm">Falar com a SHARKP</a>
          </div>
        </div>
      </nav>

      <AberturaTV />

      <section id="plataforma" className="qs-band qs-luz-esq">
        <div className="qs-wrap qs-dupla">
          <div className="qs-dupla-texto">
            <div className="qs-head" data-revelar>
              <h2 className="qs-h2">A queda chega antes do telefone.</h2>
              <p className="qs-lede">
                Ping e SNMP em cada enlace, o tempo todo. Quando algo cai, o alerta vai para o
                Telegram do plantão. Quando volta, avisa de novo.
              </p>
            </div>
            <Provas itens={MONITORA} />
          </div>
          <ChatAlertas />
        </div>
      </section>

      <section id="comando" className="qs-band">
        <div className="qs-wrap">
          <div className="qs-head qs-head-center" data-revelar>
            <h2 className="qs-h2">O veredito antes do detalhe.</h2>
            <p className="qs-lede">
              Quantas empresas estão no ar, quantas em atenção e quais caíram, com as falhas sempre
              no topo da lista.
            </p>
          </div>
          <div className="qs-showcase" data-progresso>
            <Quadro src="/sobre/comando.png" alt="Centro de Comando do uptimeX com o veredito da frota e o radar de empresas" barra="uptimeX · Centro de Comando">
              <MockComando />
            </Quadro>
          </div>
        </div>
      </section>

      <section id="seguranca" className="qs-band qs-luz-dir">
        <div className="qs-wrap qs-dupla qs-dupla-inversa">
          <div className="qs-dupla-texto">
            <div className="qs-head" data-revelar>
              <h2 className="qs-h2">Uma central, muitas empresas. Nenhuma enxerga a outra.</h2>
              <p className="qs-lede">
                Cada operador só vê as empresas a que está vinculado. A regra fica no banco de
                dados, não só na tela.
              </p>
            </div>
            <Provas itens={CONFIA} />
          </div>
          <DiagramaIsolamento />
        </div>
      </section>

      <section id="quem-somos" className="qs-band">
        <div className="qs-wrap">
          <div className="qs-about">
            <h2 className="qs-h2" data-revelar>Feito por quem opera rede, para quem opera rede.</h2>
            <div className="qs-about-text" data-revelar style={atraso(1)}>
              <p>
                <strong>O uptimeX é a central de operações da SHARKP.</strong> Nasceu dentro da rotina
                de provedor: muitos clientes, muitos enlaces e a necessidade de saber da queda antes
                do telefone tocar.
              </p>
              <p>
                Roda em Docker, com PostgreSQL, Node.js e React, e é instalado na infraestrutura do
                próprio provedor com um único script.
              </p>
              <dl className="qs-facts">
                <div><dt>O que monitora</dt><dd>Ping e SNMP</dd></div>
                <div><dt>Atualização</dt><dd>Ao vivo</dd></div>
                <div><dt>Histórico</dt><dd>Amostra, hora e dia</dd></div>
                <div><dt>Onde roda</dt><dd>No seu servidor</dd></div>
              </dl>
            </div>
          </div>
        </div>
      </section>

      <section id="contato" className="qs-band qs-cosmos-hero">
        <div className="qs-wrap qs-final" data-revelar>
          <MarcaAoAparecer largura={200} />
          <h2 className="qs-display">Saiba da queda primeiro.</h2>
          <p className="qs-lede">Fale com a SHARKP para ver o uptimeX na operação do seu provedor.</p>
          <div className="qs-ctas">
            <a href={CONTATO_URL || '#contato'} className="qs-btn qs-btn-fill" target={CONTATO_URL ? '_blank' : undefined} rel="noreferrer">
              Falar com a SHARKP
            </a>
            <button type="button" className="qs-link" onClick={onEntrar}>
              Já é cliente? {acao}
            </button>
          </div>
        </div>
      </section>

      <footer className="qs-footer">
        <div className="qs-wrap">
          <div className="qs-footer-marca">
            <LogoUptimeXNav />
            <span>by SHARKP · monitoramento de rede em tempo real</span>
          </div>
          <nav className="qs-footer-links" aria-label="Rodapé">
            {SECOES.map((s) => (
              <a key={s.id} href={`#${s.id}`}>{s.rotulo}</a>
            ))}
            <button type="button" onClick={onEntrar}>{acao}</button>
          </nav>
          <small>© 2026 SHARKP</small>
        </div>
      </footer>
    </div>
  );
}

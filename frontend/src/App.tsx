import { lazy, Suspense, useState, useEffect } from 'react';
import { Empresa } from './api';
import { useAuth } from './auth/AuthContext';
import { LogoUptimeXNav } from './components/LogoUptimeX';
import { FundoCaminhos } from './components/ui/background-paths';
import { Dashboard } from './pages/Dashboard';
import { CentroOperacao } from './pages/CentroOperacao';
import { EmpresaPainel } from './pages/EmpresaPainel';
import { TelaLogin } from './pages/Login';
import { Admin } from './pages/Admin';
import { MapaTV } from './pages/MapaTV';
import { QuemSomos } from './pages/QuemSomos';
import { PerfilMenu } from './components/PerfilMenu';
import { IconNavAdmin } from './components/NetIcons';
import { parseUrl, syncUrlToState, type Vista, type Periodo, type SubAba } from './routing';
import { api } from './api';

// Lazy: React Flow (mapa de topologia) só entra no bundle quando a aba é aberta
const Antenas = lazy(() => import('./pages/Antenas').then((m) => ({ default: m.Antenas })));
const AntenaMapaTV = lazy(() => import('./pages/AntenaMapaTV').then((m) => ({ default: m.AntenaMapaTV })));

// Vista interna ↔ rota. 'home' = nova Home macro; 'macro' = PainelMacro (Visão Macro).
type VistaInterna = 'home' | 'comando' | 'dashboard' | 'macro' | 'tv' | 'antenas' | 'antenas-tv' | 'empresa' | 'admin' | 'sobre';
function vistaFromRoute(rota: Vista): VistaInterna {
  switch (rota) {
    case 'home': return 'home';
    case 'comando': return 'comando';
    case 'macro': return 'macro';
    case 'empresas': return 'dashboard';
    case 'mapa': return 'tv';
    case 'empresa': return 'empresa';
    case 'antenas': return 'antenas';
    case 'antenas-tv': return 'antenas-tv';
    case 'admin': return 'admin';
    case 'sobre': return 'sobre';
    default: return 'home';
  }
}

function rotaFromVista(vista: VistaInterna): Vista {
  switch (vista) {
    case 'home': return 'home';
    case 'comando': return 'comando';
    case 'macro': return 'macro';
    case 'dashboard': return 'empresas';
    case 'tv': return 'mapa';
    case 'empresa': return 'empresa';
    case 'antenas': return 'antenas';
    case 'antenas-tv': return 'antenas-tv';
    case 'admin': return 'admin';
    case 'sobre': return 'sobre';
    default: return 'home';
  }
}

// Profundidade de cada vista: avançar entra da direita, voltar entra da esquerda
const PROFUNDIDADE: Record<VistaInterna, number> = { home: 0, comando: 0, dashboard: 0, macro: 0, tv: 0, antenas: 0, 'antenas-tv': 0, admin: 1, empresa: 1, sobre: 0 };

function BarraNavegacao({ vista, setVista }: { vista: VistaInterna; setVista: (v: VistaInterna) => void }) {
  const { isAdmin, logout } = useAuth();
  const destinos: { id: VistaInterna; nome: string; ativo: boolean }[] = [
    { id: 'home', nome: 'Home', ativo: vista === 'home' || vista === 'comando' },
    { id: 'dashboard', nome: 'Empresas', ativo: vista === 'dashboard' || vista === 'empresa' },
    { id: 'tv', nome: 'Mapa', ativo: vista === 'tv' },
    { id: 'antenas', nome: 'Antenas', ativo: vista === 'antenas' || vista === 'antenas-tv' },
  ];
  return (
    <header className="glass-panel relative z-50 mb-3 grid shrink-0 grid-cols-[1fr_auto] items-center gap-x-3 px-3 py-2 sm:mb-5 sm:flex sm:gap-5 sm:px-5 sm:py-3">
      <button onClick={() => setVista('home')} className="min-h-11 justify-self-start shrink-0" aria-label="Ir para o painel inicial"><LogoUptimeXNav /></button>
      <div className="col-start-2 row-start-1 flex items-center gap-2 sm:order-last sm:ml-auto">
        {isAdmin && <button onClick={() => setVista('admin')} aria-label="Configurações" aria-current={vista === 'admin' ? 'page' : undefined}
          className={`grid h-11 w-11 place-items-center rounded-full border transition-colors ${vista === 'admin' ? 'border-signal-500/60 bg-signal-600/20 text-signal-400' : 'border-white/10 text-muted hover:text-signal-400'}`}><IconNavAdmin className="h-[18px] w-[18px]" /></button>}
        <PerfilMenu onLogout={logout} />
      </div>
      <nav aria-label="Navegação principal" className="col-span-2 mt-1 grid grid-cols-4 gap-1 border-t border-white/10 pt-1 sm:mt-0 sm:flex sm:border-0 sm:pt-0">
        {destinos.map(d => <button key={d.id} onClick={() => setVista(d.id)} aria-current={d.ativo ? 'page' : undefined}
          className={`min-h-11 rounded-lg px-2 text-sm font-display transition-colors sm:px-3 ${d.ativo ? 'bg-signal-500/10 text-signal-400' : 'text-muted hover:bg-white/5 hover:text-slate-200'}`}>{d.nome}</button>)}
      </nav>
    </header>
  );
}

export default function App() {
  const { usuario } = useAuth();
  const [vista, setVista] = useState<VistaInterna>(() => {
    const route = parseUrl();
    return vistaFromRoute(route.vista);
  });
  const [direcao, setDirecao] = useState<'avante' | 'volta'>('avante');
  const [empresaAtiva, setEmpresaAtiva] = useState<Empresa | null>(null);
  const [origemEmpresa, setOrigemEmpresa] = useState<VistaInterna>('dashboard');
  const [focarEmpresaMapa, setFocarEmpresaMapa] = useState<number | undefined>(() => {
    const route = parseUrl();
    return route.focarEmpresa;
  });
  // Filtro de período da Home (?periodo=30d). Default 30d quando ausente na URL.
  const [periodoHome, setPeriodoHome] = useState<Periodo>(() => {
    const route = parseUrl();
    return route.periodo ?? '30d';
  });
  // Deep link /empresas/ID/aba: id + aba alvo pra hidratar o painel após refresh.
  const [empresaIdAlvo, setEmpresaIdAlvo] = useState<number | undefined>(() => parseUrl().empresaId);
  const [subAbaEmpresa, setSubAbaEmpresa] = useState<SubAba>(() => parseUrl().subAba ?? 'status');

  // Hidrata empresaAtiva quando a URL aponta pra uma empresa que ainda não está
  // em memória (refresh/deep link direto em /empresas/ID/aba). Só roda após o
  // login estar resolvido — senão listarEmpresas() tomaria 401 no boot.
  useEffect(() => {
    if (!usuario) return;
    if (vista !== 'empresa' || !empresaIdAlvo) return;
    if (empresaAtiva && Number(empresaAtiva.id) === empresaIdAlvo) return;
    let cancelado = false;
    api
      .listarEmpresas()
      .then((lista) => {
        if (cancelado) return;
        const alvo = lista.find((e) => Number(e.id) === empresaIdAlvo);
        if (alvo) {
          setEmpresaAtiva(alvo);
          setOrigemEmpresa('dashboard');
        } else {
          // Empresa inexistente ou sem acesso: volta pra Home.
          setVista('home');
        }
      })
      .catch(() => {
        /* Falha transitória: mantém a tela de carregamento (não redireciona). */
      });
    return () => {
      cancelado = true;
    };
  }, [usuario, vista, empresaIdAlvo, empresaAtiva]);

  // Sincronizar mudanças de vista com URL (App é a única fonte da verdade do URL)
  useEffect(() => {
    const rota = rotaFromVista(vista);
    // empresaId: usa o da empresa carregada ou, enquanto hidrata, o alvo da URL
    const empresaId = empresaAtiva?.id != null ? Number(empresaAtiva.id) : empresaIdAlvo;
    syncUrlToState({
      vista: rota,
      empresaId,
      subAba: rota === 'empresa' ? subAbaEmpresa : undefined,
      focarEmpresa: focarEmpresaMapa,
      periodo: rota === 'home' ? periodoHome : undefined,
    });
  }, [vista, empresaAtiva?.id, empresaIdAlvo, subAbaEmpresa, focarEmpresaMapa, periodoHome]);

  // Listener para botão voltar/avançar do navegador
  useEffect(() => {
    function handlePopstate() {
      const route = parseUrl();
      const novaVista = vistaFromRoute(route.vista);
      setVista(novaVista);
      setFocarEmpresaMapa(route.focarEmpresa);
      if (route.vista === 'home') setPeriodoHome(route.periodo ?? '30d');
      if (route.vista === 'empresa') {
        setEmpresaIdAlvo(route.empresaId);
        setSubAbaEmpresa(route.subAba ?? 'status');
      }
    }

    window.addEventListener('popstate', handlePopstate);
    return () => window.removeEventListener('popstate', handlePopstate);
  }, []);

  function irPara(destino: VistaInterna) {
    setDirecao(PROFUNDIDADE[destino] >= PROFUNDIDADE[vista] ? 'avante' : 'volta');
    setVista(destino);
  }

  // Página institucional — pública, fora do shell NOC (estilo galeria).
  if (vista === 'sobre') {
    return (
      <QuemSomos
        autenticado={!!usuario}
        onEntrar={() => irPara('home')}
      />
    );
  }

  if (!usuario) {
    return <TelaLogin onQuemSomos={() => irPara('sobre')} />;
  }

  // Mural da TV do suporte: ocupa a tela toda, fora do shell (sem navbar/margens).
  // Clicar numa sede abre o painel dela; "voltar" retorna ao próprio mapa.
  if (vista === 'tv')
    return (
      <div className="tema-escuro-fixo">
        <MapaTV
          focarEmpresaId={focarEmpresaMapa}
          onFecharFoco={() => setFocarEmpresaMapa(undefined)}
          onSair={() => {
            setFocarEmpresaMapa(undefined);
            setVista('dashboard');
          }}
          onAbrirEmpresa={(e) => {
            setOrigemEmpresa('tv');
            setEmpresaAtiva(e);
            // Sincroniza empresaIdAlvo/subAba com a empresa clicada. Sem isto, um
            // empresaIdAlvo ANTIGO (de uma empresa aberta antes) sobrevive e o
            // efeito de hidratação troca/derruba a navegação — abrir uma empresa
            // do radar acabava caindo na Home ("sair").
            setEmpresaIdAlvo(Number(e.id));
            setSubAbaEmpresa('status');
            setFocarEmpresaMapa(undefined);
            irPara('empresa');
          }}
        />
      </div>
    );

  // Visualização fullscreen do mapa de antenas: mesmo mecanismo do Mapa TV, mas
  // "voltar" retorna ao editor de Antenas (não ao painel inicial).
  if (vista === 'antenas-tv')
    return (
      <div className="tema-escuro-fixo">
        <Suspense fallback={<div className="fixed inset-0 z-[60] bg-deep-950 flex items-center justify-center text-sm font-mono text-muted">Carregando visualização...</div>}>
          <AntenaMapaTV onSair={() => setVista('antenas')} />
        </Suspense>
      </div>
    );

  function selecionarEmpresa(e: Empresa) {
    setOrigemEmpresa(vista === 'comando' ? 'comando' : vista === 'macro' ? 'macro' : vista === 'home' ? 'home' : 'dashboard');
    setEmpresaAtiva(e);
    setEmpresaIdAlvo(Number(e.id));
    setSubAbaEmpresa('status');
    irPara('empresa');
  }

  // Abre o Mapa focado numa empresa (deep link /mapa?empresa=ID em ação).
  // Number(): o id da empresa vem como STRING do backend; sem coagir, o MapaTV
  // compara Number(e.id) === focarEmpresaId (número === string) e nunca foca —
  // era por isso que o "Ver no mapa" do menu 3-pontinhos não funcionava.
  function verNoMapa(empresaId: number) {
    setFocarEmpresaMapa(Number(empresaId));
    setVista('tv');
  }

  return (
    <div className="relative flex h-dvh min-h-dvh flex-col overflow-x-hidden p-3 sm:p-6 safe-pad-x safe-pad-b safe-pad-t">
      <FundoCaminhos />
      <div className="mx-auto flex w-full max-w-7xl min-h-0 flex-1 flex-col">
        <BarraNavegacao vista={vista} setVista={irPara} />
        <div key={vista} className={`min-h-0 flex-1 ${direcao === 'avante' ? 'tela-avante' : 'tela-volta'}`}>
          {vista === 'admin' && <Admin />}
          {(vista === 'home' || vista === 'comando') && <CentroOperacao onSelecionar={selecionarEmpresa} />}
          {vista === 'dashboard' && <Dashboard onSelecionar={selecionarEmpresa} onVerNoMapa={verNoMapa} />}
          {vista === 'antenas' && (
            <Suspense fallback={<div className="h-full flex items-center justify-center text-sm font-mono text-muted">Carregando módulo de antenas...</div>}>
              <Antenas onAbrirVisualizacaoTV={() => setVista('antenas-tv')} />
            </Suspense>
          )}
          {vista === 'empresa' && empresaAtiva && (
            <EmpresaPainel
              key={empresaAtiva.id}
              empresa={empresaAtiva}
              aoVoltar={() => irPara(origemEmpresa)}
              onVerNoMapa={() => verNoMapa(Number(empresaAtiva.id))}
              abaInicial={subAbaEmpresa}
              onAbaChange={(a) => setSubAbaEmpresa(a)}
            />
          )}
          {vista === 'empresa' && !empresaAtiva && (
            <div className="h-full flex items-center justify-center text-sm font-mono text-muted animate-pulse">
              Carregando empresa…
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

import { useCallback, useEffect, useState } from 'react'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import api from '@/lib/api'
import { Loader2, AlertCircle } from 'lucide-react'

/**
 * Aba "Funil e receita" da página Crescimento
 * (largo-backend/src/services/planoVendas.js, `medicao`).
 *
 * Funil por etapa, ativação (primeira peça favoritada ou na sacola, uma vez
 * por conta), cadastros e receita pela origem da primeira visita, receita do
 * período e o teste A/B do título da home. "Criaram o pedido" e "Pagaram"
 * vêm do servidor: o navegador não consegue inventar nenhum dos dois.
 */

type Etapa = { chave: string; nome: string; total: number; da_anterior: number | null; das_sessoes: number | null }
type LinhaOrigem = {
  canal: string
  source: string | null
  medium: string | null
  campaign: string | null
  cadastros: number
  compradores: number
  primeiras_compras: number
  pedidos: number
  gmv: number
  receita: number
  compra_por_cadastro: number | null
}
type Variante = {
  variante: string
  sessoes: number
  viram_peca: number
  clique_comprar: number
  cadastro: number
  pago: number
  taxa_peca: number | null
  taxa_clique: number | null
  taxa_cadastro: number | null
  amostra_pequena: boolean
  p_clique: number | null
}
export type Medicao = {
  dias: number
  de: string
  ate: string
  funil: Etapa[]
  receita: {
    pedidos: number
    gmv: number
    receita: number
    ticket_medio: number | null
    reembolsados: number
    valor_reembolsado: number
    cancelados_sem_pagamento: number
  }
  ativacao: {
    total: number
    por_favorito: number
    por_sacola: number
    cadastros: number
    cadastros_ativados: number
    taxa_cadastros: number | null
  }
  origem: { disponivel: boolean; linhas: LinhaOrigem[] }
  experimento: { experimento: string; controle: string; amostra_minima: number; variantes: Variante[] }
  consentimento: { aceito: number; recusado: number; sem_resposta: number } | null
  conversoes_servidor: { ga4: boolean; meta: boolean }
  regras: string
}

const getMedicao = (dias: number): Promise<Medicao> =>
  api.get('/analytics/admin/plano-vendas/medicao', { params: { dias } })

const pct = (v: number | null | undefined) =>
  v == null ? '—' : `${(v * 100).toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%`
const brl = (v: number | null | undefined) =>
  v == null ? '—' : v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
const int = (v: number) => v.toLocaleString('pt-BR')

const CANAL: Record<string, string> = {
  pago: 'Anúncios',
  social: 'Redes (orgânico)',
  direto: 'Direto',
  busca_organica: 'Busca orgânica',
  referencia: 'Outros sites',
  email: 'E-mail',
  ia: 'Assistentes de IA',
  sem_registro: 'Conta antiga (sem origem)',
}

const VARIANTE: Record<string, string> = {
  controle: 'Controle (título atual)',
  marcas: 'Marcas',
  seguranca: 'Segurança',
  feminina: 'Moda feminina',
  garimpo: 'Garimpo',
}

const PERIODOS = [7, 28, 90]

function Numero({ titulo, valor, detalhe }: { titulo: string; valor: string; detalhe?: string }) {
  return (
    <Card>
      <CardContent className="p-4">
        <p className="text-xs text-muted-foreground">{titulo}</p>
        <p className="text-2xl font-bold">{valor}</p>
        {detalhe && <p className="text-xs text-muted-foreground mt-1">{detalhe}</p>}
      </CardContent>
    </Card>
  )
}

export default function CrescimentoMedicao() {
  const [dias, setDias] = useState(28)
  const [dados, setDados] = useState<Medicao | null>(null)
  const [carregando, setCarregando] = useState(true)
  const [erro, setErro] = useState<string | null>(null)

  const carregar = useCallback(async (n: number) => {
    setCarregando(true)
    setErro(null)
    try {
      setDados(await getMedicao(n))
    } catch (e: any) {
      setErro(e?.message || 'Não foi possível carregar o funil')
    } finally {
      setCarregando(false)
    }
  }, [])

  useEffect(() => {
    carregar(dias)
  }, [carregar, dias])

  if (carregando && !dados) {
    return (
      <div className="flex h-40 items-center justify-center">
        <Loader2 className="h-6 w-6 animate-spin text-primary" />
      </div>
    )
  }
  if (erro && !dados) {
    return (
      <Card>
        <CardContent className="flex flex-wrap items-center gap-3 p-6 text-destructive">
          <AlertCircle className="h-5 w-5" /> {erro}
          <Button variant="outline" size="sm" onClick={() => carregar(dias)}>Tentar de novo</Button>
        </CardContent>
      </Card>
    )
  }
  if (!dados) return null

  const maior = Math.max(1, ...dados.funil.map((e) => e.total))
  const r = dados.receita
  const a = dados.ativacao
  const c = dados.consentimento
  const respostas = c ? c.aceito + c.recusado + c.sem_resposta : 0

  return (
    <div className="space-y-6 min-w-0" data-testid="aba-medicao">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground max-w-3xl">{dados.regras}</p>
        <div className="flex gap-1" role="group" aria-label="Período">
          {PERIODOS.map((n) => (
            <Button key={n} size="sm" variant={n === dias ? 'default' : 'outline'} onClick={() => setDias(n)} disabled={carregando}>
              {n} dias
            </Button>
          ))}
        </div>
      </div>

      <div className="grid gap-3 grid-cols-2 lg:grid-cols-4">
        <Numero titulo="Pedidos pagos" valor={int(r.pedidos)} detalhe={`Ticket médio ${brl(r.ticket_medio)}`} />
        <Numero titulo="GMV (o que os compradores pagaram)" valor={brl(r.gmv)} />
        <Numero titulo="Receita do Largô (comissão)" valor={brl(r.receita)} />
        <Numero
          titulo="Reembolsados ou cancelados depois de pagos"
          valor={int(r.reembolsados)}
          detalhe={`${brl(r.valor_reembolsado)} · ${int(r.cancelados_sem_pagamento)} cancelados sem pagamento`}
        />
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Funil por etapa</CardTitle>
          <CardDescription>
            Cada sessão conta uma vez em cada etapa. A taxa é sobre a etapa anterior; entre parênteses, sobre as sessões.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-2">
          {dados.funil.map((e) => (
            <div key={e.chave} className="grid grid-cols-[minmax(0,9rem)_1fr_auto] sm:grid-cols-[12rem_1fr_9rem] items-center gap-2 text-sm">
              <span className="truncate" title={e.nome}>{e.nome}</span>
              <div className="h-5 rounded bg-muted overflow-hidden">
                <div className="h-full rounded bg-primary" style={{ width: `${Math.max(e.total > 0 ? 1 : 0, (e.total / maior) * 100)}%` }} />
              </div>
              <span className="text-right tabular-nums">
                <b>{int(e.total)}</b>
                {e.da_anterior != null && (
                  <span className="text-muted-foreground"> {pct(e.da_anterior)} ({pct(e.das_sessoes)})</span>
                )}
              </span>
            </div>
          ))}
        </CardContent>
      </Card>

      <Card data-testid="ativacao">
        <CardHeader>
          <CardTitle className="text-base">Ativação</CardTitle>
          <CardDescription>
            Contas que favoritaram ou puseram na sacola a primeira peça. Conta uma vez por pessoa, pelo servidor, no dia
            desse primeiro gesto: a mesma conta em dois aparelhos conta uma vez só.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-3 grid-cols-1 sm:grid-cols-2">
          <Numero
            titulo="Contas que ativaram no período"
            valor={int(a.total)}
            detalhe={`${int(a.por_favorito)} pelo favorito · ${int(a.por_sacola)} pela sacola`}
          />
          <Numero
            titulo="Contas novas que já ativaram"
            valor={pct(a.taxa_cadastros)}
            detalhe={`${int(a.cadastros_ativados)} de ${int(a.cadastros)} contas criadas no período`}
          />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Por origem da primeira visita</CardTitle>
          <CardDescription>
            Cadastros feitos no período e compras pagas no período, pela origem gravada na conta no cadastro. Quem veio do
            anúncio e comprou dias depois, entrando direto, conta para o anúncio.
          </CardDescription>
        </CardHeader>
        <CardContent className="overflow-x-auto max-w-[calc(100vw-2.5rem)] md:max-w-none">
          {!dados.origem.disponivel ? (
            <p className="text-sm text-muted-foreground">
              A origem do cadastro ainda não é gravada neste servidor. Ela passa a aparecer quando o cadastro novo estiver no ar.
            </p>
          ) : dados.origem.linhas.length === 0 ? (
            <p className="text-sm text-muted-foreground">Nenhum cadastro ou compra no período.</p>
          ) : (
            <>
            {/* No celular, um cartão por origem: os números primeiro, sem rolar para o lado. */}
            <ul className="space-y-2 md:hidden" data-testid="origem-cartoes">
              {dados.origem.linhas.map((l, i) => (
                <li key={i} className="rounded-md border p-3 text-sm">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="font-medium">{CANAL[l.canal] || l.canal}</span>
                    <span className="font-semibold tabular-nums">{brl(l.receita)}</span>
                  </div>
                  <p className="text-xs text-muted-foreground break-all">
                    {[l.source, l.medium, l.campaign].map((v) => v || '—').join(' / ')}
                  </p>
                  <dl className="mt-2 grid grid-cols-2 sm:grid-cols-4 gap-x-3 gap-y-2 text-xs">
                    <div><dt className="text-muted-foreground">Cadastros</dt><dd className="font-semibold tabular-nums">{int(l.cadastros)}</dd></div>
                    <div><dt className="text-muted-foreground">Compradores</dt><dd className="font-semibold tabular-nums">{int(l.compradores)}</dd></div>
                    <div><dt className="text-muted-foreground">1ª compra</dt><dd className="font-semibold tabular-nums">{int(l.primeiras_compras)}</dd></div>
                    <div><dt className="text-muted-foreground">GMV</dt><dd className="font-semibold tabular-nums">{brl(l.gmv)}</dd></div>
                  </dl>
                </li>
              ))}
            </ul>
            <Table className="hidden md:table">
              <TableHeader>
                <TableRow>
                  <TableHead>Canal</TableHead>
                  <TableHead>Origem / meio / campanha</TableHead>
                  <TableHead className="text-right">Cadastros</TableHead>
                  <TableHead className="text-right">Compradores</TableHead>
                  <TableHead className="text-right">1ª compra</TableHead>
                  <TableHead className="text-right">GMV</TableHead>
                  <TableHead className="text-right">Receita</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {dados.origem.linhas.map((l, i) => (
                  <TableRow key={i}>
                    <TableCell className="whitespace-nowrap">{CANAL[l.canal] || l.canal}</TableCell>
                    <TableCell className="text-xs">{[l.source, l.medium, l.campaign].map((v) => v || '—').join(' / ')}</TableCell>
                    <TableCell className="text-right">{int(l.cadastros)}</TableCell>
                    <TableCell className="text-right">{int(l.compradores)}</TableCell>
                    <TableCell className="text-right">{int(l.primeiras_compras)}</TableCell>
                    <TableCell className="text-right whitespace-nowrap">{brl(l.gmv)}</TableCell>
                    <TableCell className="text-right whitespace-nowrap">{brl(l.receita)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
            </>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Teste A/B do título da home</CardTitle>
          <CardDescription>
            Sessões que viram cada versão (evento experimento_exposto) e o que fizeram depois. O valor-p compara a taxa de
            clique em comprar com o controle: abaixo de 5% a diferença dificilmente é sorte. Com menos de{' '}
            {dados.experimento.amostra_minima} sessões numa versão, espere.
          </CardDescription>
        </CardHeader>
        <CardContent className="overflow-x-auto max-w-[calc(100vw-2.5rem)] md:max-w-none">
          {dados.experimento.variantes.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              Nenhuma sessão viu o teste no período. Ele é ligado em Configurações, chave do teste do título da home.
            </p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Versão</TableHead>
                  <TableHead className="text-right">Sessões</TableHead>
                  <TableHead className="text-right">Abriram peça</TableHead>
                  <TableHead className="text-right">Clique em comprar</TableHead>
                  <TableHead className="text-right">Criaram conta</TableHead>
                  <TableHead className="text-right">Pagaram</TableHead>
                  <TableHead className="text-right">Valor-p (clique)</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {dados.experimento.variantes.map((v) => (
                  <TableRow key={v.variante}>
                    <TableCell className="whitespace-nowrap">
                      {VARIANTE[v.variante] || v.variante}
                      {v.amostra_pequena && <Badge variant="secondary" className="ml-2">amostra pequena</Badge>}
                    </TableCell>
                    <TableCell className="text-right">{int(v.sessoes)}</TableCell>
                    <TableCell className="text-right">{pct(v.taxa_peca)}</TableCell>
                    <TableCell className="text-right">{int(v.clique_comprar)} · {pct(v.taxa_clique)}</TableCell>
                    <TableCell className="text-right">{int(v.cadastro)} · {pct(v.taxa_cadastro)}</TableCell>
                    <TableCell className="text-right">{int(v.pago)}</TableCell>
                    <TableCell className="text-right">{v.p_clique == null ? '—' : pct(v.p_clique)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Medição ligada</CardTitle>
        </CardHeader>
        <CardContent className="space-y-2 text-sm">
          <p>
            Aviso de cookies nas sessões do site:{' '}
            {c && respostas > 0
              ? `${pct(c.aceito / respostas)} aceitaram, ${pct(c.recusado / respostas)} recusaram, ${pct(c.sem_resposta / respostas)} não responderam (${int(respostas)} sessões).`
              : 'sem sessões no período.'}
          </p>
          <p className="flex flex-wrap items-center gap-2">
            Compra mandada pelo servidor:
            <Badge variant={dados.conversoes_servidor.ga4 ? 'success' : 'secondary'}>
              GA4 {dados.conversoes_servidor.ga4 ? 'ligado' : 'desligado'}
            </Badge>
            <Badge variant={dados.conversoes_servidor.meta ? 'success' : 'secondary'}>
              Meta {dados.conversoes_servidor.meta ? 'ligada' : 'desligada'}
            </Badge>
          </p>
          {!(dados.conversoes_servidor.ga4 && dados.conversoes_servidor.meta) && (
            <p className="text-xs text-muted-foreground">
              Liga com as variáveis do servidor GA4_MEASUREMENT_ID e GA4_API_SECRET (Google) e META_PIXEL_ID e META_CAPI_TOKEN (Meta).
              Desligado, o funil e a receita acima continuam completos: eles vêm dos pedidos.
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  )
}

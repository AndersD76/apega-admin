import { useCallback, useEffect, useMemo, useState } from 'react'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import {
  getPlanoVendas,
  atualizarAcaoPlano,
  lancarGastoMidia,
  apagarGastoMidia,
  gerarResumoPlano,
  PainelPlano,
  IndicadorPlano,
  FormatoIndicador,
  StatusAcao,
  SinalIndicador,
  updateSetting,
} from '@/lib/api'
import { Loader2, RefreshCw, AlertCircle, Target, Trash2, Flag, CheckCircle2, XCircle, Clock } from 'lucide-react'
import { LineChart, Line, ResponsiveContainer, Tooltip, XAxis } from 'recharts'
import CrescimentoMedicao from './CrescimentoMedicao'

/**
 * Plano de vendas de 90 dias (largo-backend/src/services/planoVendas.js).
 *
 * Tudo o que aparece aqui é calculado no servidor, sem robôs e sem contas
 * internas. "Atual" é a última semana fechada (segunda a domingo).
 */

function formatar(v: number | string | null | undefined, formato: FormatoIndicador | 'texto' | null) {
  if (v == null || v === '') return '—'
  if (formato === 'texto' || typeof v === 'string') return String(v)
  if (formato === 'pct') return `${(v * 100).toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%`
  if (formato === 'brl') return v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
  return v.toLocaleString('pt-BR', { maximumFractionDigits: 1 })
}

const diaMes = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`

const SINAL: Record<SinalIndicador, { texto: string; variant: 'success' | 'warning' | 'destructive' | 'secondary' }> = {
  verde: { texto: 'No ritmo', variant: 'success' },
  amarelo: { texto: 'Abaixo do ritmo', variant: 'warning' },
  vermelho: { texto: 'Sem avanço', variant: 'destructive' },
  sem_dado: { texto: 'Sem dado', variant: 'secondary' },
}

const STATUS: { valor: StatusAcao; texto: string }[] = [
  { valor: 'nao_iniciada', texto: 'Não iniciada' },
  { valor: 'em_andamento', texto: 'Em andamento' },
  { valor: 'concluida', texto: 'Concluída' },
]

const CANAL: Record<string, string> = {
  pago: 'Anúncios',
  social: 'Redes (orgânico)',
  direto: 'Direto',
  busca_organica: 'Busca orgânica',
  referencia: 'Outros sites',
  email: 'E-mail',
  ia: 'Assistentes de IA',
  sem_canal: 'Sem canal',
}

function IndicadorCard({ ind }: { ind: IndicadorPlano }) {
  const sinal = SINAL[ind.sinal]
  return (
    <Card className={ind.principal ? 'border-primary' : undefined}>
      <CardContent className="p-4 space-y-2">
        <div className="flex items-start justify-between gap-2">
          <p className="text-sm font-medium leading-snug">{ind.nome}</p>
          <Badge variant={sinal.variant} className="shrink-0">{sinal.texto}</Badge>
        </div>
        <div className="flex items-baseline gap-2">
          <span className="text-2xl font-bold">{formatar(ind.atual, ind.formato)}</span>
          <span className="text-xs text-muted-foreground">meta {formatar(ind.meta, ind.formato)}</span>
        </div>
        <p className="text-xs text-muted-foreground">
          Em 12/12: {formatar(ind.base, ind.formato)}
          {ind.semana_atual ? ` · semana de ${diaMes(ind.semana_atual)}` : ' · hoje'}
        </p>
        {ind.serie.length > 0 && (
          <div className="h-12">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={ind.serie}>
                <XAxis dataKey="semana" hide />
                <Tooltip
                  formatter={(v: number) => formatar(v, ind.formato)}
                  labelFormatter={(s: string) => `Semana de ${diaMes(s)}`}
                />
                <Line type="monotone" dataKey="valor" stroke="currentColor" strokeWidth={2} dot={false} connectNulls />
              </LineChart>
            </ResponsiveContainer>
          </div>
        )}
      </CardContent>
    </Card>
  )
}

function proximaSegunda() {
  const d = new Date()
  const dow = (d.getDay() + 6) % 7
  d.setDate(d.getDate() - dow)
  return d.toISOString().slice(0, 10)
}

export default function Crescimento() {
  const [dados, setDados] = useState<PainelPlano | null>(null)
  const [carregando, setCarregando] = useState(true)
  const [erro, setErro] = useState<string | null>(null)
  const [salvando, setSalvando] = useState<number | null>(null)
  const [gasto, setGasto] = useState({ semana: proximaSegunda(), campanha: 'geral', valor: '' })
  const [aviso, setAviso] = useState<string | null>(null)

  const carregar = useCallback(async () => {
    setCarregando(true)
    setErro(null)
    try {
      setDados(await getPlanoVendas(8))
    } catch (e: any) {
      setErro(e?.message || 'Não foi possível carregar o plano')
    } finally {
      setCarregando(false)
    }
  }, [])

  useEffect(() => {
    carregar()
  }, [carregar])

  const meta = useMemo(() => dados?.indicadores.filter((i) => !i.apoio) ?? [], [dados])
  const apoio = useMemo(() => dados?.indicadores.filter((i) => i.apoio) ?? [], [dados])
  const atrasadas = dados?.acoes.filter((a) => a.atrasada).length ?? 0

  const mudarAcao = async (numero: number, campos: { status?: StatusAcao; nota?: string | null }) => {
    setSalvando(numero)
    try {
      await atualizarAcaoPlano(numero, campos)
      await carregar()
    } catch (e: any) {
      setAviso(e?.message || 'Não foi possível salvar')
    } finally {
      setSalvando(null)
    }
  }

  const salvarGasto = async () => {
    try {
      await lancarGastoMidia(gasto)
      setGasto((g) => ({ ...g, valor: '' }))
      setAviso('Gasto lançado.')
      await carregar()
    } catch (e: any) {
      setAviso(e?.message || 'Não foi possível lançar o gasto')
    }
  }

  const apagarGasto = async (id: number) => {
    await apagarGastoMidia(id)
    await carregar()
  }

  const resumo = async () => {
    try {
      const r = await gerarResumoPlano()
      setAviso(r.titulo)
      await carregar()
    } catch (e: any) {
      setAviso(e?.message || 'Não foi possível gerar o resumo')
    }
  }

  if (carregando && !dados) {
    return (
      <div className="flex h-64 items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    )
  }

  if (erro && !dados) {
    return (
      <Card>
        <CardContent className="flex items-center gap-3 p-6 text-destructive">
          <AlertCircle className="h-5 w-5" /> {erro}
          <Button variant="outline" size="sm" onClick={carregar}>Tentar de novo</Button>
        </CardContent>
      </Card>
    )
  }

  if (!dados) return null

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2"><Target className="h-6 w-6" /> Crescimento</h1>
          <p className="text-sm text-muted-foreground">
            Plano de vendas de {diaMes(dados.periodo.inicio)} a {diaMes(dados.periodo.fim)}. {dados.regras}
          </p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" size="sm" onClick={resumo}>Gerar resumo da semana</Button>
          <Button variant="outline" size="sm" onClick={carregar} disabled={carregando}>
            <RefreshCw className={`h-4 w-4 mr-1 ${carregando ? 'animate-spin' : ''}`} /> Atualizar
          </Button>
        </div>
      </div>

      {aviso && (
        <div className="rounded-md border bg-muted px-4 py-2 text-sm flex justify-between">
          <span>{aviso}</span>
          <button className="text-muted-foreground" onClick={() => setAviso(null)}>fechar</button>
        </div>
      )}

      <Tabs defaultValue="metas">
        <TabsList className="flex-wrap h-auto">
          <TabsTrigger value="metas">Metas</TabsTrigger>
          <TabsTrigger value="medicao">Funil e receita</TabsTrigger>
          <TabsTrigger value="funil">Funil por canal</TabsTrigger>
          <TabsTrigger value="acoes">Ações{atrasadas ? ` (${atrasadas} atrasadas)` : ''}</TabsTrigger>
          <TabsTrigger value="portoes">Portões</TabsTrigger>
          <TabsTrigger value="demanda">Demanda não atendida</TabsTrigger>
          <TabsTrigger value="gasto">Gasto de mídia</TabsTrigger>
          <TabsTrigger value="divulgacao">Divulgação</TabsTrigger>
        </TabsList>

        <TabsContent value="metas" className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {meta.map((ind) => <IndicadorCard key={ind.chave} ind={ind} />)}
          </div>
          <div>
            <h2 className="text-sm font-semibold mb-2">Indicadores das ações</h2>
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
              {apoio.map((ind) => <IndicadorCard key={ind.chave} ind={ind} />)}
            </div>
          </div>
          {dados.avisos.length > 0 && (
            <Card>
              <CardHeader><CardTitle className="text-base">Resumos de segunda</CardTitle></CardHeader>
              <CardContent className="space-y-4">
                {dados.avisos.map((a) => (
                  <details key={a.id}>
                    <summary className="cursor-pointer text-sm">{a.titulo}</summary>
                    {/* HTML gerado pelo próprio servidor, só com dado agregado. */}
                    <div className="prose prose-sm mt-2 text-sm" dangerouslySetInnerHTML={{ __html: a.html || '' }} />
                  </details>
                ))}
              </CardContent>
            </Card>
          )}
        </TabsContent>

        <TabsContent value="medicao">
          <CrescimentoMedicao />
        </TabsContent>

        <TabsContent value="funil">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Funil por canal e campanha</CardTitle>
              <CardDescription>
                Sessões das semanas de {diaMes(dados.semanas[0])} até hoje. Uma sessão conta uma vez em cada etapa.
                O custo aparece quando o gasto da campanha está lançado com o mesmo nome do utm_campaign.
              </CardDescription>
            </CardHeader>
            <CardContent className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Canal</TableHead>
                    <TableHead>Campanha</TableHead>
                    <TableHead className="text-right">Sessões</TableHead>
                    <TableHead className="text-right">Viram peça</TableHead>
                    <TableHead className="text-right">Clicaram em comprar</TableHead>
                    <TableHead className="text-right">Checkout</TableHead>
                    <TableHead className="text-right">Pagos</TableHead>
                    <TableHead className="text-right">Gasto</TableHead>
                    <TableHead className="text-right">Custo por peça vista</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {dados.funil.map((l) => (
                    <TableRow key={`${l.plataforma}|${l.canal}|${l.campanha}`}>
                      <TableCell>{CANAL[l.canal] || l.canal}{l.plataforma === 'app' ? ' (app)' : ''}</TableCell>
                      <TableCell className="max-w-[180px] truncate">{l.campanha}</TableCell>
                      <TableCell className="text-right">{l.sessoes}</TableCell>
                      <TableCell className="text-right">
                        {l.viram_peca} <span className="text-xs text-muted-foreground">({formatar(l.sessoes ? l.viram_peca / l.sessoes : null, 'pct')})</span>
                      </TableCell>
                      <TableCell className="text-right">{l.clique_comprar}</TableCell>
                      <TableCell className="text-right">{l.checkout}</TableCell>
                      <TableCell className="text-right">{l.pagos}</TableCell>
                      <TableCell className="text-right">{formatar(l.gasto, 'brl')}</TableCell>
                      <TableCell className="text-right">{formatar(l.custo_por_peca, 'brl')}</TableCell>
                    </TableRow>
                  ))}
                  {dados.funil.length === 0 && (
                    <TableRow><TableCell colSpan={9} className="text-center text-muted-foreground">Sem sessões no período.</TableCell></TableRow>
                  )}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="acoes">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Plano de ações</CardTitle>
              <CardDescription>
                Ao marcar uma ação como concluída, ela entra no histórico de mudanças com a data, para comparar o indicador antes e depois.
              </CardDescription>
            </CardHeader>
            <CardContent className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>#</TableHead>
                    <TableHead>Ação</TableHead>
                    <TableHead>Dono</TableHead>
                    <TableHead>Fase</TableHead>
                    <TableHead>Indicador</TableHead>
                    <TableHead className="text-right">Hoje</TableHead>
                    <TableHead className="text-right">Meta</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Nota</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {dados.acoes.map((a) => (
                    <TableRow key={a.numero} className={a.atrasada ? 'bg-red-50 dark:bg-red-950/30' : undefined}>
                      <TableCell>{a.numero}</TableCell>
                      <TableCell className="min-w-[260px] text-sm">
                        {a.titulo}
                        <div className="text-xs text-muted-foreground">
                          Prazo {diaMes(a.prazo)}{a.atrasada ? ' · atrasada' : ''}
                        </div>
                      </TableCell>
                      <TableCell className="text-sm">{a.dono}</TableCell>
                      <TableCell>{a.fase}</TableCell>
                      <TableCell className="text-xs min-w-[160px]">{a.indicador_nome || '—'}</TableCell>
                      <TableCell className="text-right">{formatar(a.atual, a.indicador_formato)}</TableCell>
                      <TableCell className="text-right">{formatar(a.meta, a.indicador_formato)}</TableCell>
                      <TableCell>
                        <select
                          className="rounded-md border bg-background px-2 py-1 text-sm"
                          value={a.status}
                          disabled={salvando === a.numero}
                          onChange={(e) => mudarAcao(a.numero, { status: e.target.value as StatusAcao })}
                        >
                          {STATUS.map((s) => <option key={s.valor} value={s.valor}>{s.texto}</option>)}
                        </select>
                      </TableCell>
                      <TableCell className="min-w-[200px]">
                        <Input
                          defaultValue={a.nota || ''}
                          placeholder="Anotação"
                          className="h-8 text-sm"
                          onBlur={(e) => {
                            const v = e.target.value.trim()
                            if (v !== (a.nota || '')) mudarAcao(a.numero, { nota: v || null })
                          }}
                        />
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="portoes" className="grid gap-4 lg:grid-cols-3">
          {dados.portoes.map((p) => (
            <Card key={p.numero}>
              <CardHeader>
                <CardTitle className="text-base flex items-center gap-2"><Flag className="h-4 w-4" /> Portão {p.numero} · {diaMes(p.data)}</CardTitle>
                <CardDescription>
                  Fim da fase "{p.nome}". Semanas avaliadas: {p.semanas.map(diaMes).join(', ')}.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                <Badge variant={p.status === 'atingido' ? 'success' : p.status === 'nao_atingido' ? 'destructive' : 'secondary'}>
                  {p.status === 'atingido' ? 'Atingido' : p.status === 'nao_atingido' ? 'Não atingido' : 'Em andamento'}
                </Badge>
                {p.criterios.map((c) => (
                  <div key={c.texto} className="flex items-start gap-2 text-sm">
                    {c.ok ? <CheckCircle2 className="h-4 w-4 text-green-600 mt-0.5" /> : p.status === 'em_andamento' ? <Clock className="h-4 w-4 text-muted-foreground mt-0.5" /> : <XCircle className="h-4 w-4 text-red-600 mt-0.5" />}
                    <span>{c.texto}: <b>{formatar(c.valor, c.formato)}</b></span>
                  </div>
                ))}
              </CardContent>
            </Card>
          ))}
        </TabsContent>

        <TabsContent value="demanda" className="grid gap-4 lg:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Buscas sem resultado</CardTitle>
              <CardDescription>Últimos {dados.demanda.dias} dias. Pauta para captar peças e vendedores.</CardDescription>
            </CardHeader>
            <CardContent>
              <Table>
                <TableHeader><TableRow><TableHead>Termo</TableHead><TableHead className="text-right">Vezes</TableHead></TableRow></TableHeader>
                <TableBody>
                  {dados.demanda.buscasVazias.map((b) => (
                    <TableRow key={b.termo}><TableCell>{b.termo}</TableCell><TableCell className="text-right">{b.vezes}</TableCell></TableRow>
                  ))}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Categorias: procura x oferta</CardTitle>
              <CardDescription>Visualizações por peça à venda. Alto = muita procura para pouca peça.</CardDescription>
            </CardHeader>
            <CardContent>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Categoria</TableHead>
                    <TableHead className="text-right">Peças</TableHead>
                    <TableHead className="text-right">Visualizações</TableHead>
                    <TableHead className="text-right">Por peça</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {dados.demanda.categorias.map((c) => (
                    <TableRow key={c.categoria}>
                      <TableCell>{c.categoria}</TableCell>
                      <TableCell className="text-right">{c.pecas}</TableCell>
                      <TableCell className="text-right">{c.visualizacoes}</TableCell>
                      <TableCell className="text-right">{c.por_peca.toLocaleString('pt-BR')}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="divulgacao">
          <Divulgacao dados={dados.divulgacao} aoSalvar={carregar} />
        </TabsContent>

        <TabsContent value="gasto">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Gasto de mídia por semana</CardTitle>
              <CardDescription>
                Lançado pela agência ou pelo admin toda segunda. Use o nome do utm_campaign para ver o custo por campanha, ou "geral" para o total.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex flex-wrap items-end gap-2">
                <label className="text-sm">Semana (segunda)
                  <Input type="date" value={gasto.semana} onChange={(e) => setGasto({ ...gasto, semana: e.target.value })} className="h-9" />
                </label>
                <label className="text-sm">Campanha
                  <Input value={gasto.campanha} onChange={(e) => setGasto({ ...gasto, campanha: e.target.value })} className="h-9" />
                </label>
                <label className="text-sm">Valor (R$)
                  <Input inputMode="decimal" value={gasto.valor} onChange={(e) => setGasto({ ...gasto, valor: e.target.value })} className="h-9 w-32" />
                </label>
                <Button size="sm" onClick={salvarGasto} disabled={!gasto.valor}>Lançar</Button>
              </div>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Semana</TableHead>
                    <TableHead>Campanha</TableHead>
                    <TableHead className="text-right">Valor</TableHead>
                    <TableHead />
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {dados.gastos.map((g) => (
                    <TableRow key={g.id}>
                      <TableCell>{diaMes(g.semana)}</TableCell>
                      <TableCell>{g.campanha}</TableCell>
                      <TableCell className="text-right">{formatar(g.valor, 'brl')}</TableCell>
                      <TableCell className="text-right">
                        <Button variant="ghost" size="sm" onClick={() => apagarGasto(g.id)} aria-label="Apagar">
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                  {dados.gastos.length === 0 && (
                    <TableRow><TableCell colSpan={4} className="text-center text-muted-foreground">Nenhum gasto lançado ainda.</TableCell></TableRow>
                  )}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  )
}

/**
 * Divulgação pelas vendedoras (ação 17): visitas e compras que o link do
 * "Divulgar peça" de cada uma trouxe nos últimos 28 dias, e o bônus por venda.
 * O bônus fica desligado (0) e o pagamento é manual: a tabela só mostra quanto.
 */
function Divulgacao({ dados, aoSalvar }: { dados: PainelPlano['divulgacao']; aoSalvar: () => void }) {
  const [valor, setValor] = useState(String(dados?.bonus_por_venda ?? 0))
  const [salvando, setSalvando] = useState(false)
  const [erro, setErro] = useState<string | null>(null)
  const linhas = dados?.linhas ?? []

  const salvar = async () => {
    const n = Number(valor.replace(',', '.'))
    if (!Number.isFinite(n) || n < 0 || n > 100) {
      setErro('Valor entre 0 e 100.')
      return
    }
    setSalvando(true)
    setErro(null)
    try {
      await updateSetting('bonus_divulgacao_reais', n)
      aoSalvar()
    } catch (e: any) {
      setErro(e?.message || 'Não foi possível salvar.')
    } finally {
      setSalvando(false)
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Divulgação pelas vendedoras</CardTitle>
        <CardDescription>
          Visitas e compras vindas do botão "Divulgar peça" nos últimos {dados?.dias ?? 28} dias. A compra conta para
          quem trouxe a visita, mesmo que seja de outra peça.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex flex-wrap items-end gap-2">
          <div>
            <label className="text-sm font-medium">Bônus por venda (R$)</label>
            <Input value={valor} onChange={(e) => setValor(e.target.value)} className="w-28" inputMode="decimal" />
          </div>
          <Button onClick={salvar} disabled={salvando}>
            {salvando ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}Salvar
          </Button>
          <p className="text-xs text-muted-foreground">0 = desligado. O pagamento é manual: a tabela mostra quanto seria.</p>
        </div>
        {erro && <p className="text-sm text-destructive">{erro}</p>}
        {linhas.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nenhuma visita por link de divulgação no período.</p>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Vendedora</TableHead>
                <TableHead className="text-right">Visitas</TableHead>
                <TableHead className="text-right">Clicaram em comprar</TableHead>
                <TableHead className="text-right">Compras</TableHead>
                <TableHead className="text-right">Bônus</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {linhas.map((l) => (
                <TableRow key={l.quem ?? 'sem'}>
                  <TableCell>{l.nome}</TableCell>
                  <TableCell className="text-right">{l.visitas}</TableCell>
                  <TableCell className="text-right">{l.cliques_comprar}</TableCell>
                  <TableCell className="text-right">{l.compras}</TableCell>
                  <TableCell className="text-right">{l.bonus > 0 ? `R$ ${l.bonus.toFixed(2).replace('.', ',')}` : '—'}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </CardContent>
    </Card>
  )
}

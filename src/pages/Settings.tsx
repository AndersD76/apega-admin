import { useState, useEffect } from 'react'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Separator } from '@/components/ui/separator'
import { getSettings, updateSetting, SETTINGS_WITHOUT_EFFECT, Settings as SettingsType } from '@/lib/api'
import {
  Percent,
  DollarSign,
  Bell,
  Shield,
  Save,
  Store,
  Globe,
  Truck,
  CreditCard,
  Loader2,
  RefreshCw,
  AlertCircle,
  AlertTriangle,
  CheckCircle,
} from 'lucide-react'

/**
 * Aviso de campo inerte.
 *
 * O painel grava doze chaves em `settings`, mas hoje o backend so LE quatro
 * (`commission_free`, `commission_outlet`, `first_purchase_shipping_discount` e
 * `cashback_buyer` — a whitelist em `analytics.js` documenta isso). As outras
 * oito sao salvas e nunca consultadas: o operador mudava a "Taxa PIX" achando
 * que tinha mudado a taxa cobrada, e nada acontecia. Enquanto as regras nao
 * forem ligadas, a tela precisa dizer a verdade em cada campo.
 */
function SemEfeito({ children }: { children?: React.ReactNode }) {
  return (
    <p className="flex items-start gap-1.5 rounded-md bg-amber-100 px-2 py-1.5 text-xs text-amber-900 dark:bg-amber-900/30 dark:text-amber-200">
      <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
      <span>
        <strong>Ainda nao aplicado pelo sistema.</strong> O valor fica salvo, mas nenhuma
        regra do backend le esta configuracao hoje.{children ? ' ' : ''}{children}
      </span>
    </p>
  )
}

/**
 * Réguas de e-mail e recursos de retenção (backend: services/interruptores.js).
 * Todos nascem desligados: ao ligar, o sistema passa a escrever para pessoas
 * reais na rodada seguinte do CRM (a cada 30 min).
 */
const RETENCAO = [
  ['crm_onboarding_comprador_ativo', 'Boas-vindas de quem compra (4 e-mails)',
    'Dia 0 como funciona, dia 1 peças do estilo da pessoa, dia 3 Compra garantida, dia 6 benefício da primeira compra (só se estiver ligado em Taxas). Sai da régua quem compra ou anuncia. Substitui o e-mail de boas-vindas e o lembrete do 4º dia.'],
  ['crm_onboarding_vendedor_ativo', 'Boas-vindas de quem vende (3 e-mails)',
    'Depois da primeira peça no ar: como anunciar, fotos que vendem e divulgar com o próprio link (o bônus por venda só aparece se estiver configurado).'],
  ['crm_checkout_abandonado_ativo', 'Checkout abandonado (3 e-mails)',
    '1 h, 24 h e 72 h depois de abrir o checkout sem pagar. Para quando a pessoa compra ou a peça sai do ar.'],
  ['crm_beneficio_primeira_compra_ativo', 'Benefício da primeira compra (3 e-mails)',
    'Aos 10, 20 e 35 dias de conta sem compra, lembra o benefício de frete. Só para quem aceitou promoções; nunca diz que o benefício acaba.'],
  ['crm_reconquista_ativo', 'Reconquista (3 e-mails)',
    '30, 60 e 90 dias sem aparecer, com o número real de peças novas dos interesses da pessoa. Sem peça nova, não manda.'],
  ['crm_pagamento_pendente_ativo', 'Pagamento pendente (3 e-mails)',
    'Oferta aceita esperando pagamento: um lembrete com o link para Minhas Ofertas e outro antes de a reserva vencer. Pix ou cartão que venceu sem pagamento: um aviso com o link da peça, se ela voltou para a vitrine. Transacional.'],
  ['avise_me_ativo', 'Avise-me (alertas de busca)',
    'Mostra "Avise-me" na busca e na categoria e manda, no máximo uma vez por dia, as peças novas que combinam com o alerta.'],
  ['indicacao_ativa', 'Indique e ganhe',
    'Mostra a tela de indicação no app e aceita códigos novos. Quem indica ganha o crédito de indicação no saldo quando a primeira compra da pessoa indicada é paga. O código só é aceito em conta com até 7 dias e sem compra paga; primeira compra de peça de quem indicou não gera crédito. Só ligue quando o cadastro do app guardar o código do link (?ref) e aplicar depois de criar a conta: sem isso o link não registra a indicação.'],
  ['upsell_lojista_ativo', 'Convite para conta lojista',
    'Quem tem 15 peças ou mais no ar vê, em Minhas peças, o cartão com a taxa de lojista e o que precisa (CNPJ). O cartão avisa que a taxa nova vale para peça anunciada ou editada depois da troca: as que já estão no ar não são reprecificadas sozinhas.'],
] as const

/** Marca [ATIVA] os campos que o backend realmente le. */
function Ativa() {
  return (
    <p className="flex items-start gap-1.5 text-xs text-green-700 dark:text-green-400">
      <CheckCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
      <span>Aplicada pelo sistema em tempo real.</span>
    </p>
  )
}

export default function Settings() {
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [success, setSuccess] = useState<string | null>(null)
  const [settings, setSettings] = useState<SettingsType>({
    // Placeholders ate o fetch responder — alinhados com o settings do banco
    // para que uma falha de rede nao exiba taxa errada na tela.
    commission_free: 20,
    commission_outlet: 5,
    first_purchase_shipping_discount: 20,
    first_purchase_shipping_cap: 0,
    crm_favoritos_ativo: 0,
    crm_reativar_vendedores_ativo: 0,
    ab_titulo_home: 0,
    vender_comparativo: 0,
    ...Object.fromEntries(RETENCAO.map(([chave]) => [chave, 0])),
    pix_fee: 0.99,
    card_fee_percent: 3.99,
    card_fee_fixed: 0.39,
    boleto_fee: 3.49,
    withdrawal_fee: 2.00,
    min_withdrawal: 20,
    release_days: 3,
    // 2 pontos percentuais: mesmo fallback de `DEFAULT_CASHBACK_RATE` em
    // services/orderState.js. O placeholder era 5 e nao correspondia a nada.
    cashback_buyer: 2,
    cart_abandon_hours: 1,
    // Piso da oferta: routes/offers.js usa 70 quando a chave nao existe.
    min_offer_percent: 70,
  })

  const fetchSettings = async () => {
    setLoading(true)
    setError(null)

    try {
      const res = await getSettings()
      if (res.success && res.settings) {
        setSettings(prev => ({
          ...prev,
          ...res.settings,
        }))
      }
    } catch (err: any) {
      console.error('Erro ao carregar configuracoes:', err)
      setError(err.message || 'Erro ao carregar configuracoes')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    fetchSettings()
  }, [])

  const handleSave = async (section: string) => {
    setSaving(true)
    setError(null)
    setSuccess(null)

    try {
      const updates: { key: string; value: any }[] = []

      if (section === 'fees') {
        updates.push(
          { key: 'commission_free', value: settings.commission_free },
          { key: 'commission_outlet', value: settings.commission_outlet },
          { key: 'pix_fee', value: settings.pix_fee },
          { key: 'card_fee_percent', value: settings.card_fee_percent },
          { key: 'card_fee_fixed', value: settings.card_fee_fixed },
          { key: 'boleto_fee', value: settings.boleto_fee },
          { key: 'withdrawal_fee', value: settings.withdrawal_fee },
          { key: 'first_purchase_shipping_discount', value: settings.first_purchase_shipping_discount },
          { key: 'first_purchase_shipping_cap', value: settings.first_purchase_shipping_cap },
        )
      } else if (section === 'financial') {
        updates.push(
          { key: 'min_withdrawal', value: settings.min_withdrawal },
          { key: 'release_days', value: settings.release_days },
          { key: 'cashback_buyer', value: settings.cashback_buyer },
          { key: 'min_offer_percent', value: settings.min_offer_percent },
        )
      } else if (section === 'site') {
        updates.push(
          { key: 'ab_titulo_home', value: settings.ab_titulo_home ?? 0 },
          { key: 'vender_comparativo', value: settings.vender_comparativo ?? 0 },
        )
      } else if (section === 'seo') {
        updates.push(
          { key: 'seo_frete_teto_reais', value: settings.seo_frete_teto_reais ?? 0 },
          { key: 'seo_frete_prazo_max_dias', value: settings.seo_frete_prazo_max_dias ?? 0 },
        )
      } else if (section === 'notifications') {
        updates.push(
          { key: 'cart_abandon_hours', value: settings.cart_abandon_hours },
          { key: 'crm_favoritos_ativo', value: settings.crm_favoritos_ativo ?? 0 },
          { key: 'crm_reativar_vendedores_ativo', value: settings.crm_reativar_vendedores_ativo ?? 0 },
          ...RETENCAO.map(([chave]) => ({ key: chave, value: settings[chave] ?? 0 })),
        )
      }

      // Um campo apagado vira NaN no parseFloat e o backend responde 400 com a
      // mensagem da whitelist. Barrar aqui da um erro compreensivel na tela.
      const invalid = updates.find(u => !Number.isFinite(Number(u.value)))
      if (invalid) {
        throw new Error(`Preencha um numero valido para "${invalid.key}"`)
      }

      for (const update of updates) {
        await updateSetting(update.key, update.value)
      }

      setSuccess('Configuracoes salvas com sucesso!')
      setTimeout(() => setSuccess(null), 3000)
    } catch (err: any) {
      console.error('Erro ao salvar configuracoes:', err)
      setError(err.message || 'Erro ao salvar configuracoes')
    } finally {
      setSaving(false)
    }
  }

  // A marcacao vem da lista exportada por lib/api.ts (espelho da whitelist do
  // backend), e nao de um `if` escrito a mao aqui: quando uma regra for ligada,
  // basta tirar a chave da lista e o aviso some de todas as telas de uma vez.
  const semEfeito = (key: string) => (SETTINGS_WITHOUT_EFFECT as readonly string[]).includes(key)

  const handleChange = (key: string, value: number) => {
    setSettings(prev => ({ ...prev, [key]: value }))
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center h-96">
        <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
      </div>
    )
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Configuracoes</h1>
          <p className="text-muted-foreground">Gerencie as configuracoes do marketplace</p>
        </div>
        <Button variant="outline" onClick={fetchSettings} disabled={loading}>
          <RefreshCw className={`mr-2 h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
          Atualizar
        </Button>
      </div>

      {error && (
        <div className="flex items-center gap-2 p-4 bg-destructive/10 text-destructive rounded-lg">
          <AlertCircle className="h-5 w-5" />
          <span>{error}</span>
        </div>
      )}

      {success && (
        <div className="flex items-center gap-2 p-4 bg-green-500/10 text-green-600 rounded-lg">
          <CheckCircle className="h-5 w-5" />
          <span>{success}</span>
        </div>
      )}

      <Tabs defaultValue="fees">
        <TabsList>
          <TabsTrigger value="fees">Taxas</TabsTrigger>
          <TabsTrigger value="payments">Pagamentos</TabsTrigger>
          <TabsTrigger value="notifications">Notificacoes</TabsTrigger>
          <TabsTrigger value="site">Site</TabsTrigger>
          <TabsTrigger value="security">Seguranca</TabsTrigger>
        </TabsList>

        <TabsContent value="fees" className="mt-6 space-y-6">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Percent className="h-5 w-5" />
                Taxas de Comissao
              </CardTitle>
              <CardDescription>Configure as taxas cobradas nas transacoes</CardDescription>
            </CardHeader>
            <CardContent className="space-y-6">
              <div className="grid gap-4 md:grid-cols-2">
                <div className="space-y-2">
                  <label className="text-sm font-medium">Comissao Vendedor Free</label>
                  <div className="relative">
                    <Input
                      type="number"
                      value={settings.commission_free}
                      onChange={(e) => handleChange('commission_free', parseFloat(e.target.value))}
                      className="pr-8"
                    />
                    <span className="absolute right-3 top-2.5 text-muted-foreground">%</span>
                  </div>
                  <p className="text-xs text-muted-foreground">Taxa padrao para todos os vendedores</p>
                  <Ativa />
                </div>
                <div className="space-y-2">
                  <label className="flex items-center gap-2 text-sm font-medium">
                    <Store className="h-4 w-4 text-primary" />
                    Comissao Lojista (PJ)
                  </label>
                  <div className="relative">
                    <Input
                      type="number"
                      value={settings.commission_outlet}
                      onChange={(e) => handleChange('commission_outlet', parseFloat(e.target.value))}
                      className="pr-8"
                    />
                    <span className="absolute right-3 top-2.5 text-muted-foreground">%</span>
                  </div>
                  <p className="text-xs text-muted-foreground">Contas com CNPJ (lojistas)</p>
                  <Ativa />
                </div>
              </div>

              <Separator />

              <div className="grid gap-4 md:grid-cols-2">
                <div className="space-y-2">
                  <label className="flex items-center gap-2 text-sm font-medium">
                    <Truck className="h-4 w-4 text-primary" />
                    Desconto no frete — primeira compra
                  </label>
                  <div className="relative">
                    <Input
                      type="number"
                      value={settings.first_purchase_shipping_discount}
                      onChange={(e) => handleChange('first_purchase_shipping_discount', parseFloat(e.target.value))}
                      className="pr-8"
                    />
                    <span className="absolute right-3 top-2.5 text-muted-foreground">%</span>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    Vale so no primeiro pedido pago do comprador. 0 desliga a promocao.
                  </p>
                  <Ativa />
                </div>
                <div className="space-y-2">
                  <label className="flex items-center gap-2 text-sm font-medium">
                    <Truck className="h-4 w-4 text-primary" />
                    Teto do desconto no frete
                  </label>
                  <div className="relative">
                    <span className="absolute left-3 top-2.5 text-muted-foreground">R$</span>
                    <Input
                      type="number"
                      step="0.01"
                      value={settings.first_purchase_shipping_cap ?? 0}
                      onChange={(e) => handleChange('first_purchase_shipping_cap', parseFloat(e.target.value))}
                      className="pl-9"
                    />
                  </div>
                  <p className="text-xs text-muted-foreground">
                    Limite em reais por pedido. Com 100% e teto de R$ 20, a primeira compra tem frete
                    gratis ate R$ 20. 0 = sem teto. Plano de vendas, acao 7.
                  </p>
                  <Ativa />
                </div>
              </div>

              <Separator />

              <div className="grid gap-4 md:grid-cols-3">
                <div className="space-y-2">
                  <label className="text-sm font-medium">Taxa PIX</label>
                  <div className="relative">
                    <Input
                      type="number"
                      step="0.01"
                      value={settings.pix_fee}
                      onChange={(e) => handleChange('pix_fee', parseFloat(e.target.value))}
                      className="pr-8"
                    />
                    <span className="absolute right-3 top-2.5 text-muted-foreground">%</span>
                  </div>
                  {semEfeito('pix_fee') && <SemEfeito>A taxa cobrada de verdade e a do contrato com o Asaas.</SemEfeito>}
                </div>
                <div className="space-y-2">
                  <label className="text-sm font-medium">Taxa Cartao (%)</label>
                  <div className="relative">
                    <Input
                      type="number"
                      step="0.01"
                      value={settings.card_fee_percent}
                      onChange={(e) => handleChange('card_fee_percent', parseFloat(e.target.value))}
                      className="pr-8"
                    />
                    <span className="absolute right-3 top-2.5 text-muted-foreground">%</span>
                  </div>
                  {semEfeito('card_fee_percent') && <SemEfeito>A taxa cobrada de verdade e a do contrato com o Asaas.</SemEfeito>}
                </div>
                <div className="space-y-2">
                  <label className="text-sm font-medium">Taxa Cartao (Fixa)</label>
                  <div className="relative">
                    <span className="absolute left-3 top-2.5 text-muted-foreground">R$</span>
                    <Input
                      type="number"
                      step="0.01"
                      value={settings.card_fee_fixed}
                      onChange={(e) => handleChange('card_fee_fixed', parseFloat(e.target.value))}
                      className="pl-10"
                    />
                  </div>
                  {semEfeito('card_fee_fixed') && <SemEfeito>A taxa cobrada de verdade e a do contrato com o Asaas.</SemEfeito>}
                </div>
              </div>

              <div className="grid gap-4 md:grid-cols-2">
                <div className="space-y-2">
                  <label className="text-sm font-medium">Taxa de Saque</label>
                  <div className="relative">
                    <span className="absolute left-3 top-2.5 text-muted-foreground">R$</span>
                    <Input
                      type="number"
                      step="0.01"
                      value={settings.withdrawal_fee}
                      onChange={(e) => handleChange('withdrawal_fee', parseFloat(e.target.value))}
                      className="pl-10"
                    />
                  </div>
                  {semEfeito('withdrawal_fee') && <SemEfeito>Nenhuma taxa e descontada do saque hoje.</SemEfeito>}
                </div>
              </div>

              <Button onClick={() => handleSave('fees')} disabled={saving}>
                {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
                Salvar Alteracoes
              </Button>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <DollarSign className="h-5 w-5" />
                Configuracoes Financeiras
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-6">
              <div className="grid gap-4 md:grid-cols-3">
                <div className="space-y-2">
                  <label className="text-sm font-medium">Saque Minimo</label>
                  <div className="relative">
                    <span className="absolute left-3 top-2.5 text-muted-foreground">R$</span>
                    <Input
                      type="number"
                      value={settings.min_withdrawal}
                      onChange={(e) => handleChange('min_withdrawal', parseFloat(e.target.value))}
                      className="pl-10"
                    />
                  </div>
                  {semEfeito('min_withdrawal') && <SemEfeito>O minimo aceito continua sendo o do codigo de pagamentos.</SemEfeito>}
                </div>
                <div className="space-y-2">
                  <label className="text-sm font-medium">Dias para Liberacao</label>
                  <Input
                    type="number"
                    value={settings.release_days}
                    onChange={(e) => handleChange('release_days', parseInt(e.target.value))}
                  />
                  <p className="text-xs text-muted-foreground">Apos confirmacao de entrega</p>
                  {semEfeito('release_days') && <SemEfeito>O saldo do vendedor e creditado pela maquina de estados do pedido, sem esperar estes dias.</SemEfeito>}
                </div>
                <div className="space-y-2">
                  <label className="text-sm font-medium">Oferta mínima (%)</label>
                  <Input
                    type="number"
                    value={settings.min_offer_percent}
                    onChange={(e) => handleChange('min_offer_percent', parseInt(e.target.value))}
                  />
                  <p className="text-xs text-muted-foreground">Menor oferta que um comprador pode fazer, em % do preço da peça. Na Quarta do Largô vale o preço com desconto.</p>
                </div>
                <div className="space-y-2">
                  <label className="text-sm font-medium">Cashback Comprador</label>
                  <div className="relative">
                    <Input
                      type="number"
                      value={settings.cashback_buyer}
                      onChange={(e) => handleChange('cashback_buyer', parseFloat(e.target.value))}
                      className="pr-8"
                      min={0}
                      max={20}
                      step="0.5"
                    />
                    <span className="absolute right-3 top-2.5 text-muted-foreground">%</span>
                  </div>
                  {/* Pontos percentuais, nao fracao: `2` significa 2%. O backend
                      (services/orderState.js) divide por 100 na leitura e recusa
                      valor fora de 0-20. Gravar `0.02` aqui daria 0,02% de cashback. */}
                  <p className="text-xs text-muted-foreground">
                    Em pontos percentuais: <strong>2 = 2%</strong> do valor do pedido. Entre 0 e 20.
                  </p>
                  <Ativa />
                </div>
              </div>

              <Button onClick={() => handleSave('financial')} disabled={saving}>
                {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
                Salvar Alteracoes
              </Button>
            </CardContent>
          </Card>

          {/* shippingDetails do JSON-LD da peca (services/seo.js). O Google pede
              preco e prazo de frete; o Largo cota por CEP. So sai quando os dois
              campos estao acima de zero: e uma promessa publica da empresa. */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Truck className="h-5 w-5" />
                Frete no Google (dados estruturados da peca)
              </CardTitle>
              <CardDescription>
                O Google pede, em cada peca, o frete maximo e o prazo de entrega. Preencha so com valores que a
                empresa garante para qualquer CEP do Brasil. Com qualquer campo em 0, a pagina nao declara frete.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-6">
              <div className="grid gap-4 md:grid-cols-2">
                <div className="space-y-2">
                  <label className="text-sm font-medium">Frete maximo declarado</label>
                  <div className="relative">
                    <span className="absolute left-3 top-2.5 text-muted-foreground">R$</span>
                    <Input
                      type="number"
                      step="0.01"
                      min={0}
                      max={500}
                      value={settings.seo_frete_teto_reais ?? 0}
                      onChange={(e) => handleChange('seo_frete_teto_reais', parseFloat(e.target.value))}
                      className="pl-9"
                    />
                  </div>
                  <p className="text-xs text-muted-foreground">0 = nao declarar frete.</p>
                  <Ativa />
                </div>
                <div className="space-y-2">
                  <label className="text-sm font-medium">Prazo maximo de transporte</label>
                  <div className="relative">
                    <Input
                      type="number"
                      step="1"
                      min={0}
                      max={60}
                      value={settings.seo_frete_prazo_max_dias ?? 0}
                      onChange={(e) => handleChange('seo_frete_prazo_max_dias', parseInt(e.target.value))}
                      className="pr-12"
                    />
                    <span className="absolute right-3 top-2.5 text-muted-foreground">dias</span>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    Depois da postagem. O prazo de postagem (ate 3 dias) ja entra sozinho.
                  </p>
                  <Ativa />
                </div>
              </div>
              <Button onClick={() => handleSave('seo')} disabled={saving}>
                {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
                Salvar Alteracoes
              </Button>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="payments" className="mt-6">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <CreditCard className="h-5 w-5" />
                Gateways de Pagamento
              </CardTitle>
              <CardDescription>Configure os provedores de pagamento</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex items-center justify-between rounded-lg border p-4">
                <div className="flex items-center gap-4">
                  <div className="h-10 w-10 rounded bg-green-100 flex items-center justify-center">
                    <span className="font-bold text-green-600">PIX</span>
                  </div>
                  <div>
                    <p className="font-medium">PIX</p>
                    <p className="text-sm text-muted-foreground">Pagamento instantaneo</p>
                  </div>
                </div>
                <Badge variant="success">Ativo</Badge>
              </div>

              <div className="flex items-center justify-between rounded-lg border p-4">
                <div className="flex items-center gap-4">
                  <div className="h-10 w-10 rounded bg-blue-100 flex items-center justify-center">
                    <CreditCard className="h-5 w-5 text-blue-600" />
                  </div>
                  <div>
                    <p className="font-medium">Cartao de Credito</p>
                    <p className="text-sm text-muted-foreground">Visa, Mastercard, Elo</p>
                  </div>
                </div>
                <Badge variant="success">Ativo</Badge>
              </div>

            </CardContent>
          </Card>
        </TabsContent>

        {/* Pagina que vende (home, /vender, /taxas). As duas chaves nascem
            desligadas: o teste muda o titulo que cada visitante ve, e a
            comparacao cita um concorrente numa pagina publica. */}
        <TabsContent value="site" className="mt-6">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Globe className="h-5 w-5" />
                Site: home, /vender e /taxas
              </CardTitle>
              <CardDescription>Aparece no site em até 10 minutos depois de salvar.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-6">
              <div className="space-y-4">
                {([
                  ['ab_titulo_home', 'Teste A/B do título da home',
                    'Cada visitante novo recebe uma de 5 versões do título e fica sempre com a mesma. A exibição é registrada como "experimento_exposto" (experimento titulo_home; campo variante = versão sorteada, campo mostrada = versão que apareceu na tela) no GA4 e na telemetria própria. Desligado, todo mundo vê o título principal.'],
                  ['vender_comparativo', 'Comparação com o Enjoei em /vender e /taxas',
                    'Mostra lado a lado quem paga a taxa, tarifa fixa e saque, com o dado do Enjoei copiado da central de ajuda deles em 15/12/2026 e o link da fonte. Se o Enjoei mudar as regras, desligue até atualizar o texto em services/landing.js.'],
                ] as const).map(([chave, titulo, texto]) => {
                  const ligado = Number(settings[chave] ?? 0) === 1
                  return (
                    <div key={chave} className="flex items-start justify-between gap-4">
                      <div>
                        <p className="font-medium">{titulo}</p>
                        <p className="text-sm text-muted-foreground">{texto}</p>
                      </div>
                      <Button
                        type="button"
                        variant={ligado ? 'default' : 'outline'}
                        onClick={() => handleChange(chave, ligado ? 0 : 1)}
                      >
                        {ligado ? 'Ligado' : 'Desligado'}
                      </Button>
                    </div>
                  )
                })}
                <p className="text-xs text-muted-foreground">Salve para aplicar.</p>
              </div>
              <Button onClick={() => handleSave('site')} disabled={saving}>
                {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
                Salvar Alteracoes
              </Button>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="notifications" className="mt-6">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Bell className="h-5 w-5" />
                Configuracoes de Notificacao
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-2">
                <label className="text-sm font-medium">Tempo para Abandono de Carrinho</label>
                <div className="flex items-center gap-2">
                  <Input
                    type="number"
                    value={settings.cart_abandon_hours}
                    onChange={(e) => handleChange('cart_abandon_hours', parseInt(e.target.value))}
                    className="w-24"
                  />
                  <span className="text-muted-foreground">hora(s)</span>
                </div>
                <p className="text-xs text-muted-foreground">
                  Tempo apos ultima atividade para considerar carrinho abandonado
                </p>
                {semEfeito('cart_abandon_hours') && (
                  <SemEfeito>A tela de Carrinhos usa 24 h fixas, definidas na consulta do backend.</SemEfeito>
                )}
              </div>

              <Separator />

              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="font-medium">E-mail de Recuperacao</p>
                    <p className="text-sm text-muted-foreground">Enviar e-mail para carrinhos abandonados</p>
                  </div>
                  <Badge variant="success">Ativo</Badge>
                </div>
                <div className="flex items-center justify-between">
                  <div>
                    <p className="font-medium">Push de Recuperacao</p>
                    <p className="text-sm text-muted-foreground">Enviar push notification</p>
                  </div>
                  <Badge variant="success">Ativo</Badge>
                </div>
              </div>

              <Separator />

              {/* Automacoes do plano de vendas (acoes 11 e 14). Desligadas por
                  padrao: ao ligar, o CRM passa a mandar push a pessoas reais na
                  rodada seguinte (a cada 30 min). */}
              <div className="space-y-4">
                {([
                  ['crm_favoritos_ativo', 'Lembrete de favoritos',
                    'Push 24 a 72 h depois de favoritar uma peça que continua à venda e não está no carrinho. No máximo um a cada 7 dias por pessoa.'],
                  ['crm_reativar_vendedores_ativo', 'Reativar vendedores parados',
                    'Push e e-mail para quem tem peças no ar e não anuncia há 14 dias, com o número de visitas das peças. Uma vez a cada 30 dias por pessoa.'],
                ] as const).map(([chave, titulo, texto]) => {
                  const ligado = Number(settings[chave] ?? 0) === 1
                  return (
                    <div key={chave} className="flex items-start justify-between gap-4">
                      <div>
                        <p className="font-medium">{titulo}</p>
                        <p className="text-sm text-muted-foreground">{texto}</p>
                      </div>
                      <Button
                        type="button"
                        variant={ligado ? 'default' : 'outline'}
                        onClick={() => handleChange(chave, ligado ? 0 : 1)}
                      >
                        {ligado ? 'Ligado' : 'Desligado'}
                      </Button>
                    </div>
                  )
                })}
                <p className="text-xs text-muted-foreground">Salve para aplicar.</p>
              </div>

              <Separator />

              <div className="space-y-4">
                <div>
                  <p className="font-medium">E-mails do ciclo de vida e retenção</p>
                  <p className="text-sm text-muted-foreground">
                    Respeitam as preferências de e-mail de cada pessoa e levam link de descadastro.
                    Somando estas réguas e as antigas (carrinho, favoritos, reativação, anúncio parado),
                    cada pessoa recebe no máximo 1 e-mail automático a cada 20 h (3 por semana). Ficam fora
                    do teto os avisos sobre pedidos e ofertas e os alertas do Avise-me, que a própria pessoa
                    pediu. Prévias em growth/emails.
                  </p>
                </div>
                {RETENCAO.map(([chave, titulo, texto]) => {
                  const ligado = Number(settings[chave] ?? 0) === 1
                  return (
                    <div key={chave} className="flex items-start justify-between gap-4">
                      <div>
                        <p className="font-medium">{titulo}</p>
                        <p className="text-sm text-muted-foreground">{texto}</p>
                      </div>
                      <Button
                        type="button"
                        variant={ligado ? 'default' : 'outline'}
                        onClick={() => handleChange(chave, ligado ? 0 : 1)}
                      >
                        {ligado ? 'Ligado' : 'Desligado'}
                      </Button>
                    </div>
                  )
                })}
                <p className="text-xs text-muted-foreground">Salve para aplicar.</p>
              </div>

              <Button onClick={() => handleSave('notifications')} disabled={saving}>
                {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
                Salvar Alteracoes
              </Button>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="security" className="mt-6">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Shield className="h-5 w-5" />
                Seguranca
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <p className="font-medium">Autenticacao de Dois Fatores</p>
                  <p className="text-sm text-muted-foreground">Exigir 2FA para admins</p>
                </div>
                <Badge variant="success">Ativo</Badge>
              </div>
              <Separator />
              <div className="flex items-center justify-between">
                <div>
                  <p className="font-medium">Logs de Auditoria</p>
                  <p className="text-sm text-muted-foreground">Registrar todas as acoes administrativas</p>
                </div>
                <Badge variant="success">Ativo</Badge>
              </div>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  )
}

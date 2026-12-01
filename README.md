# Gestão Home Office — App Desktop Windows (v2.0)

Aplicativo desktop nativo para **Windows 10/11** construído com **Electron + React + TypeScript + Tailwind CSS + SQLite (`sql.js`)**, projetado para controle preciso de carga de trabalho, múltiplos cronômetros simultâneos, análise visual de produtividade, exportação de relatórios e geração de resumos executivos com IA (Google Gemini).

---

## Download (Windows)

Você pode baixar o instalador ou a versão portátil diretamente pela aba **[Releases](../../releases)** do repositório no GitHub:

- **`Gestao Home Office Setup 2.0.0.exe`**: instalador padrão para Windows (cria atalhos no Menu Iniciar e Área de Trabalho).
- **`Gestao Home Office 2.0.0.exe`**: versão portátil (basta baixar e executar, sem instalação).

---

## Principais Recursos

### 1. Carga de Trabalho, Tarefas & Heartbeat
- **Cronômetros baseados em timestamp real (`Date.now()`)**: sem travamentos ou perda de segundos, mesmo com vários timers rodando em paralelo ou ao alternar entre páginas.
- **Checklist de tarefas ao vivo**: adicione, edite, marque como concluída ou remova tarefas planejadas durante a sessão de trabalho, além de manter um rascunho de anotações.
- **Edição pós-conclusão**: revise e edite anotações, tarefas concluídas, projeto ou horários de qualquer sessão já finalizada (tanto na página de Carga de Trabalho quanto em Projetos & Histórico).
- **Heartbeat automático & Recuperação de Crash**: grava snapshots atomicamente no SQLite local ao iniciar, pausar, editar tarefas/rascunho e periodicamente a cada 5 minutos (configurável de 1 a 30 min). Caso o app feche abruptamente ou o PC desligue, um pop-up de recuperação permite **Continuar de onde parou**, **Anotar e Encerrar** ou **Descartar**.
- **Fechamento seguro**: ao tentar fechar a janela com atividade em andamento, o app oferece finalizar/anotar agora, sair salvando snapshot para recuperar ao reabrir ou continuar trabalhando.

### 2. Múltiplos Timers (Foco, Relaxamento, Alongamento & Customizados)
- Execute **vários timers simultaneamente** com anel de progresso em tempo real.
- Crie e personalize novos timers definindo nome, categoria, modo (**Contagem Regressiva** ou **Cronômetro Progressivo**), duração, cor, som de alerta/sucesso, tempo de soneca, pausa automática do trabalho e registro automático no Dashboard.
- **Encadeamento ("um após o outro")**: configure se um timer deve iniciar o próximo automaticamente ou exibir um pop-up de confirmação/adiamento.

### 3. Resumo com IA (Google AI Studio / Gemini)
- **Modelos suportados**:
  - `gemini-4-hydrogen` (padrão no nível `low`; aceita `low`, `medium`, `high` e `xhigh` — `minimal` não suportado).
  - `gemini-3.5-flash-lite` (suporta `minimal`, `low`, `medium` e `high`).
  - Compatível com chaves do **Nível Gratuito** e tier pago do Google AI Studio.
- **Chave de API segura em `.env`**: configurada na página **Configurações** (com botão de teste `"oi"`), armazenada localmente em `.env` e nunca salva no frontend — exibindo apenas os 4 primeiros e 4 últimos dígitos (`XXXX...YYYY`).
- **Prompt editável e persistido**: oculto por padrão na interface, editável livremente e salvo no último estado utilizado (com opção de restaurar o template executivo padrão).
- **Recorte por filtros & Revisão pré-envio**: filtre por período, projeto e etiquetas para injetar as anotações das cargas de trabalho no prompt; revise/edite todo o texto em um pop-up de confirmação antes do envio.
- **Histórico & Custo**: exibe loading durante a chamada, salva cada resumo gerado em arquivo local (`ai_summaries/`), permite copiar/exportar e mostra contagem de tokens e custo estimado.

### 4. Dashboard, Projetos & Relatórios
- **Gráficos interativos (`Recharts`)** com filtros por **Dia, Semana, Mês, Ano ou Período Personalizado**, além de filtros múltiplos por **Projetos**, **Etiquetas** e **Atividades**.
- **Exportação `.xlsx` e `.txt`**:
  - Planilha Excel formatada com abas `Resumo por Projeto` e `Detalhamento`.
  - Relatório `.txt` estruturado com opção de incluir ou omitir detalhes/tarefas.
- **Gestão de Projetos & Etiquetas**: criação, edição, arquivamento, cores personalizadas e busca textual no histórico.
- **Migração automática legada**: importa projetos, etiquetas e históricos CSV da versão Python anterior (`legacy_python/`) sem duplicar registros.
- **Tema Escuro e Claro** alternável na barra superior ou em Configurações.

---

## Desenvolvimento & Build Local

### Pré-requisitos
- **Node.js 22+** e **npm**

### Comandos

```powershell
# Instalar dependências
npm install

# Rodar em modo desenvolvimento (Vite + Electron)
npm run dev

# Verificar tipos TypeScript e rodar testes unitários (Vitest)
npm run typecheck
npm test

# Gerar build de produção (dist/)
npm run build

# Gerar instalador Windows (.exe NSIS) e executável portátil (.exe) em release/
npm run build:win
```

> **Nota sobre chave de API em desenvolvimento:** você pode configurar a chave pela tela **Configurações** do app ou preencher `GEMINI_API_KEY=` no arquivo `.env` na raiz do projeto (ignorado pelo Git).

---

## Estrutura do Projeto

- `src/main/`: processo principal Electron, banco SQLite (`sql.js`), migrador CSV, exportadores `.xlsx`/`.txt` e cliente REST Gemini.
- `src/preload/`: ponte IPC segura (`contextBridge`).
- `src/renderer/`: interface React + TypeScript + Tailwind CSS v4.
- `src/shared/`: tipos, helpers de data local e catálogo/prompt de IA compartilhados.
- `tests/`: testes automatizados com Vitest.
- `legacy_python/`: backup preservado da versão Python/NiceGUI anterior.

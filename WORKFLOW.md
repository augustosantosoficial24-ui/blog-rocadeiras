# Workflow Claude Code + Cursor Composer

## Como funciona

Quando voce pedir uma feature ou corrigir algo, o sistema decide automaticamente
qual IA e melhor para a tarefa.

## Decisao rapida

| Se a tarefa for... | Use... | Motivo |
|---|---|---|
| Arquitetura, API, backend | Claude Code (Opus) | Precisa de raciocinio profundo |
| Refatoracao grande | Claude Code (Opus) | Contexto amplo necessario |
| Nova funcionalidade completa | Claude Code (Opus) | Planejamento tecnico |
| Bug simples | Cursor Composer | Rapido, direto |
| Ajuste de CSS/Tailwind | Cursor Composer | Iteracao rapida |
| Documentacao | Cursor Composer | Tarefa repetitiva |
| Teste unitario | Cursor Composer | Padrao, nao precisa de Opus |
| Traducao | Cursor Composer | Tarefa mecanica |
| Componente pequeno isolado | Cursor Composer | Baixa complexidade |

## Fluxo Git

```
main (protegido)
  ├── feat/nova-feature      ← Claude Code (worktree)
  ├── fix/bug-login          ← Cursor Composer
  ├── docs/readme-atualizado ← Cursor Composer
  └── style/botao-cor        ← Cursor Composer
```

- Sempre trabalhar em branch separada
- Merge so apos testes
- Claude Code usa worktree para features grandes
- Cursor Composer faz branch simples para tarefas pequenas

import { useCompanyStore } from '@/stores/useCompanyStore';
import { useFundingStore } from '@/stores/useFundingStore';
import { usePipelineStore } from '@/stores/usePipelineStore';
import { useAppStore } from '@/stores/useAppStore';

export function buildAssistantContext(currentPage: string) {
  const companies = useCompanyStore.getState().companies;
  const rounds = useFundingStore.getState().rounds;
  const pipeline = usePipelineStore.getState();
  const project = useAppStore.getState().project;

  const sectors = [...new Set(companies.map((c) => c.sector))];
  const companiesWithRounds = new Set(rounds.map((r) => r.company_id));

  return {
    current_page: currentPage,
    project_name: project?.name || 'Unnamed project',
    project_summary: {
      total_companies: companies.length,
      sectors,
      companies_with_pdfs: companies.filter((c) => c.pdf_count > 0).length,
    },
    pipeline: {
      state: pipeline.state,
      processed: pipeline.companies.reduce((s, c) => s + c.processed, 0),
      passed: pipeline.companies.reduce((s, c) => s + c.passed, 0),
      failed: pipeline.companies.reduce((s, c) => s + c.failed, 0),
    },
    funding: {
      total_rounds: rounds.length,
      companies_with_funding: companiesWithRounds.size,
      coverage_pct: companies.length
        ? Math.round((companiesWithRounds.size / companies.length) * 100)
        : 0,
    },
  };
}

const PAGE_SUGGESTIONS: Record<string, string[]> = {
  '/step/2': [
    'Summarize my company list',
    'Which sectors have the most companies?',
  ],
  '/step/4': [
    "What's the current pipeline status?",
    'Which companies had the most failures?',
  ],
  '/step/5': [
    'Explain this validation error',
    "What's the most common failure?",
  ],
  '/step/6': [
    'Is my data ready for export?',
    "What's my data coverage?",
  ],
  '/funding-rounds': [
    'Which companies are missing funding data?',
    "What's the average time between rounds?",
  ],
  '/funding-timeline': [
    'Which sectors raise fastest?',
    'Summarize funding progression',
  ],
  '/combined-export': [
    'Is my merged dataset ready?',
    "What's my data coverage?",
  ],
};

export function getSuggestionsForPage(pathname: string): string[] {
  return PAGE_SUGGESTIONS[pathname] || [
    'How many companies do I have?',
    'Help me fix an error',
  ];
}

export async function mockAssistantResponse(
  message: string,
  context: ReturnType<typeof buildAssistantContext>
): Promise<string> {
  await new Promise((r) => setTimeout(r, 1200));

  const lower = message.toLowerCase();

  if (lower.includes('status') || lower.includes('pipeline')) {
    const p = context.pipeline;
    return `The pipeline is **${p.state}**. ${p.processed} PDFs processed — ${p.passed} passed, ${p.failed} failed.`;
  }

  if (lower.includes('fix') || lower.includes('prompt') || lower.includes('claude code')) {
    return `Here's a Claude Code prompt to investigate:\n\n\`\`\`\nCheck the validation service for the error described below and suggest a fix:\n\nError: ${message}\n\nLook at app/services/validation_service.py and app/services/extraction_service.py.\n\`\`\`\n\nCopy this and paste it into Claude Code.`;
  }

  if (lower.includes('company') || lower.includes('companies')) {
    const s = context.project_summary;
    return `You have **${s.total_companies}** companies registered across **${s.sectors.length}** sectors: ${s.sectors.join(', ') || 'none'}.`;
  }

  if (lower.includes('funding') || lower.includes('round')) {
    const f = context.funding;
    return `**${f.total_rounds}** funding rounds tracked across **${f.companies_with_funding}** companies. Coverage: ${f.coverage_pct}% of companies have funding data.`;
  }

  if (lower.includes('sector')) {
    const s = context.project_summary;
    return `You have **${s.sectors.length}** sectors: ${s.sectors.join(', ') || 'none yet'}.`;
  }

  return `I'll be able to help with that once the AI backend is connected. For now, you can check the relevant page in the app or ask me to generate a Claude Code prompt for any technical issues.`;
}

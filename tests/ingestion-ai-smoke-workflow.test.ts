import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { expect, it } from 'vitest';

const workflows = path.join(import.meta.dirname, '..', '.github', 'workflows');

it('las comprobaciones live de IA son manuales, de sólo lectura y sin coste', async () => {
  const ci = await readFile(path.join(workflows, 'ci.yml'), 'utf8');
  for (const [file, command, step] of [
    ['ai-live-smoke.yml', 'ai:smoke', 'smoke'],
    ['ai-live-qualification.yml', 'ai:qualify', 'qualify'],
  ] as const) {
    const yaml = await readFile(path.join(workflows, file), 'utf8');
    expect(yaml, file).toMatch(/^\s+workflow_dispatch:/m);
    expect(yaml, file).not.toMatch(/^\s*(?:pull_request(?:_target)?|push|schedule):/m);
    expect(yaml, file).toMatch(/^\s+contents:\s*read\s*$/m);
    expect(yaml, file).not.toMatch(/:\s*write\s*$/m);
    expect(yaml, file).toMatch(/AI_ZERO_COST_ONLY:\s*['"]?true['"]?\s*$/m);
    expect(yaml, file).toMatch(/AI_CACHE:\s*['"]?off['"]?\s*$/m);
    expect(yaml, file).not.toContain('AI_STATE_DIR');
    expect(yaml, file).not.toMatch(/ingest:sync|gh pr create|git commit/);
    expect(ci).not.toContain(command);
    expect(ci).not.toContain(file.replace('.yml', ''));
    // Keep diagnostic artifacts even on failure, and propagate the failure to Actions.
    expect(yaml, file).toMatch(/if:\s*always\(\)\s*\n\s*uses:\s*actions\/upload-artifact@/);
    expect(yaml, file).toContain(`steps.${step}.outputs.exit_code != '0'`);
    expect(yaml, file).toContain(`run: exit "\${{ steps.${step}.outputs.exit_code }}"`);
  }
});

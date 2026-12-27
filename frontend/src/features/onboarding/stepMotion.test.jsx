// @vitest-environment jsdom
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { OnboardingStepper } from './OnboardingStepper.jsx';
import { RiskStep } from './RiskStep.jsx';

const questions = [1, 2, 3].map((n) => ({ id: `q${n}`, text: `Soal ${n}`, options: [{ code: 'A', text: 'Ya' }] }));
const at = (index) => (
  <RiskStep questionnaireStatus="ready" onReload={() => {}} questionnaire={{ questionnaireVersion: 'v1', disclaimer: null }} questions={questions} answers={{}} index={index} status="idle"
    notice={null} attention={null} expired={false} onChoose={() => {}} onGoTo={() => {}} onSubmit={() => {}} onRecheck={() => {}} onDismissNotice={() => {}} />
);

describe('the onboarding moves the way the customer goes', () => {
  it('the first question is simply there; the next one comes from the right, the one before it from the left', () => {
    const { rerender } = render(at(0));
    const way = () => screen.getByRole('heading', { name: /^Soal/ }).closest('.mo-next, .mo-prev')?.className ?? null;
    expect(way()).toBeNull();
    rerender(at(1));
    expect(way()).toBe('mo-next');
    rerender(at(0));
    expect(way()).toBe('mo-prev');
  });

  it('a line joins each step to the next one, filled when the step is done; nothing follows the last step', () => {
    const step = (id, status) => ({ id, label: id, status, text: status });
    render(<OnboardingStepper steps={[step('a', 'done'), step('b', 'current'), step('c', 'todo')]} />);
    const [a, b, c] = screen.getAllByRole('listitem');
    expect(a).toHaveClass('mo-join');
    expect(a).toHaveAttribute('data-done');
    expect(b).toHaveClass('mo-join');
    expect(b).not.toHaveAttribute('data-done');
    expect(c).not.toHaveClass('mo-join');
  });
});

const DEFAULT_STEPS = [
  'Welcome',
  'Consent',
  'Symptom Intake',
  'Rash Camera',
  'Vitals / Tests',
  'Summary',
  'RMP Review',
];

interface StepperProps {
  currentStep: number;
  steps?: readonly string[];
}

export function Stepper({
  currentStep,
  steps = DEFAULT_STEPS,
}: StepperProps) {
  return (
    <ol className="ui-stepper" aria-label="Checkup progress">
      {steps.map((label, index) => {
        const stepNumber = index + 1;
        const state =
          stepNumber < currentStep
            ? 'complete'
            : stepNumber === currentStep
              ? 'current'
              : 'upcoming';

        return (
          <li
            aria-current={state === 'current' ? 'step' : undefined}
            className={`ui-stepper__step ui-stepper__step--${state}`}
            key={label}
          >
            <span className="ui-stepper__number">
              {state === 'complete' ? '✓' : stepNumber}
            </span>
            <span className="ui-stepper__label">{label}</span>
          </li>
        );
      })}
    </ol>
  );
}

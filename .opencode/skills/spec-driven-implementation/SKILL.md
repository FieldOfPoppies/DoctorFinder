---
name: spec-driven-implementation
description: Implementation, feature, bug fix, refactor, spec-driven development, TDD, ADR, docs. Use when changing code in a repository and the work should follow spec-first tests, clean code, current architecture/docs, decision records, and verified small iterations.
---

# Spec-Driven Implementation

## Purpose

Use this skill to implement changes in small, verified iterations while keeping specifications, tests, architecture, decision records, documentation, and release state consistent with the code.

## Non-negotiable rules

- Work in small, independently verifiable iterations.
- Use a fresh Git branch for each iteration. Ask for confirmation before creating it.
- If a request contains two or more features, finish the first feature completely before starting the second.
- A feature is not finished until its tests, refactor, documentation, and verification pass.
- Clarify material ambiguity before implementation; do not guess when behavior would change.
- No production code without a specification and a failing test.
- No specification without testable acceptance criteria.
- Do not skip red → green → refactor.
- Keep documentation in the same change as the behavior it describes.
- Keep architecture boundaries intact and domain logic pure.
- For DoctorFinder, apply the desktop and mobile support rule in `AGENTS.md` to every user-facing change by default. A request focused on one layout does not waive support for the other; only an explicit user decision can create a scoped exception.
- Do not invent libraries or commands; verify what the repository already uses.
- Never log, commit, or publish secrets.
- Do not commit, push, deploy, or publish unless explicitly requested.
- Do not claim done based on intent; claim done only after verification.

## Workflow

### 0. Slice the work

- Break the request into the smallest useful, independently testable slices.
- Put the slices in a visible task list and keep exactly one slice active.
- State which slice is being worked on and what must be true before the next one starts.
- Complete the active slice through verification before touching code for the next one.
- If the active slice is blocked, stop and ask rather than starting a later slice.
- Do not combine unrelated features into one implementation, test batch, or commit.

#### Confirm the branch before starting

- In a new session, after the first user prompt for implementation work, check the current branch and ask whether to create a new branch before making edits.
- After a successful push, ask whether to create a new branch for the next iteration. Before starting any additional iteration, ask even if the previous one was not pushed.
- Name the current branch and propose a name for the new one. Wait for the user's answer before creating the branch or starting edits. If the user declines, pause unless they explicitly authorize continuing on the current branch for that iteration.
- Follow-up prompts within the same iteration stay on its branch unless the user requests otherwise.

### 1. Analyze and research

- Read the relevant code, tests, README, specification, architecture notes, decision records, test plan, and CI/config files.
- Identify existing conventions, module boundaries, data flow, persistence, error handling, and user-facing language.
- Check for documentation drift before changing behavior.
- Research external behavior or best practices when the repository does not answer the question.
- Prefer authoritative sources and record useful findings in the spec, architecture, or ADR when they affect the design.
- Assess ambiguity and risk. Ask the user when alternatives would produce different behavior.
- If a safe assumption is necessary, record it explicitly in the spec or ADR.

### 2. Specify first

- Add or update the specification with stable requirement IDs.
- Make every requirement observable and testable.
- Include happy paths, invalid inputs, empty states, failure paths, cancellation, accessibility, privacy, and user-facing messages where relevant.
- Define acceptance criteria before choosing implementation details.
- For DoctorFinder user-facing changes, specify how the affected task works in both layouts. Reuse shared behavior even when controls or placement differ. Record any explicitly approved exception in the spec or acceptance notes.
- Do not change code until the requirement is clear enough to derive failing tests.

### 3. Plan tests

- Add a new iteration or section to the test plan with stable test-case numbers.
- List desired behaviors before writing tests.
- Prefer pure domain tests first, then integration/UI tests for wiring and visible behavior.
- For bug fixes, first reproduce the bug with a failing test.
- For each requirement, ensure at least one test can demonstrate conformance.
- Include desktop and phone browser checks for affected DoctorFinder flows; test shared behavior once where appropriate and verify the controls and layout at both widths. Use the responsive section in `docs/test-plan.md` to choose viewport and device checks.
- Keep test names behavior-oriented and aligned with the requirement.

### 4. Red

- Write exactly one failing test at a time.
- Run the smallest relevant test command and confirm the failure is the expected one.
- An unexpected failure is information; investigate before implementing.
- Do not write production code before observing the expected failure.

### 5. Green

- Write the minimum production code that makes the current test pass.
- Follow existing naming, module layout, error handling, and dependency direction.
- Use existing libraries and utilities unless a new dependency is justified and documented.
- Keep domain logic pure and independent of UI, storage, network, or runtime globals.
- Keep persistence formats backward-compatible or provide an explicit migration.
- Never expose or log secrets, tokens, credentials, or private user data.
- Do not change unrelated tests to make a test pass. If behavior intentionally changed, update the spec, test plan, and affected tests deliberately.

### 6. Refactor

- Refactor only after the tests are green.
- Remove duplication, improve names, simplify control flow, and localize change.
- Make small behavioral-preserving steps and rerun tests after each meaningful cleanup.
- Treat difficult tests as a design signal and improve the boundary instead of adding special cases.
- Do not add speculative abstractions, frameworks, or configuration.

### 7. Keep documentation current

Update the relevant documentation in the same change:

| Documentation | Update when |
| --- | --- |
| `README.md` or top-level guide | User-facing features, setup, commands, release artifacts, or operational behavior changes. |
| Specification | Requirements, acceptance criteria, data contracts, or user-visible behavior changes. |
| Architecture | Boundaries, data flow, persistence, interfaces, adapters, deployment shape, or technical constraints change. |
| Decision records / ADRs | A significant, hard-to-reverse, cross-cutting, or architecture-affecting choice is made. |
| Test plan | Tests are added, renamed, removed, or acceptance checks change. |
| Runbooks / release notes | Operational or publication steps change. |

- Use stable IDs for requirements, test cases, and ADRs.
- Link requirement IDs to test names and ADRs where traceability helps.
- Never silently renumber or reuse IDs with a different meaning.
- Update stale documentation discovered during analysis, even if the behavior itself is unchanged.
- Keep docs concise, factual, and consistent with the code.

### 8. Decision records

- Write an ADR for choices about structure, dependencies, interfaces, persistence, security, non-functional behavior, tooling, or construction technique.
- Skip ADRs for trivial, reversible, local, or already-standardized decisions.
- Keep one significant decision per ADR.
- Include date, status, context, options considered, decision, and consequences.
- Explain why alternatives were rejected.
- Include all known consequences, positive and negative.
- Treat accepted ADRs as append-only history.
- When a decision changes, add a new ADR that supersedes the old one and link them.
- If external research influenced the decision, cite the source in the ADR or related doc.

### 9. Verify

- Discover verification commands from README, package manifests, CI config, or repo docs.
- Do not assume a test framework, lint command, or build script exists.
- Run the relevant tests, typecheck, lint, build, and diff checks available in the repository.
- Run the full suite before declaring a slice complete.
- Run manual acceptance checks when behavior is visual, interactive, external, or release-related.
- Verify edge cases and error paths, not only the happy path.
- Record exact commands and results when reporting completion.
- For DoctorFinder user-facing changes, report the desktop and mobile checks performed and any gaps, including real iPhone Safari when it matters and was unavailable. Do not treat DOM tests or desktop device emulation as real-iPhone verification.
- If verification cannot be completed, say what is blocked and keep the slice active.

### 10. Review and release

- Before committing, inspect status, full diff, diff checks, and recent commit style.
- Stage only intended files and confirm no secrets, credentials, generated junk, or unrelated edits are included.
- Commit only when explicitly requested.
- Push only when explicitly requested.
- Regenerate release artifacts after code changes when the artifact is part of the work.
- Publish only to explicitly requested locations.
- Verify published artifacts with size, path, and hash where applicable.
- Report uncommitted changes and stale generated artifacts clearly.
- After creating or changing opencode config, skills, agents, commands, or plugins, tell the user to restart opencode.

## Definition of done

A slice is done only when all of the following are true:

- The requirement is recorded with a stable ID.
- The test plan lists the relevant test cases.
- At least one test was observed failing before implementation.
- Production code is minimal, clean, and follows repo conventions.
- Refactoring is complete with tests green.
- README, spec, architecture, ADRs, and test plan are updated where relevant.
- Documentation drift found during the work is resolved or reported.
- Full verification passes.
- The next slice has not been started before this one was complete.
- No commit, push, deploy, or publish happened without explicit permission.

## Anti-patterns

- Starting feature two while feature one is still red or undocumented.
- Writing implementation first and retrofitting tests.
- Treating tests as documentation while the spec and test plan are stale.
- Rewriting accepted ADR history instead of superseding it.
- Skipping refactor because tests pass.
- Assuming commands, libraries, schemas, or deployment targets.
- Mixing unrelated changes into one slice or commit.
- Publishing artifacts without regenerating and verifying them.

import { afterEach, describe, expect, it } from 'vitest';
import { createSandboxLauncherEnvironment, WindowsJobObjectLauncher } from '../../../src/extensions/security/sandboxLauncher.js';

const originalOpenAIKey = process.env.OPENAI_API_KEY;
const originalGitHubToken = process.env.GITHUB_TOKEN;
const originalHostValue = process.env.FLOAT_TEST_HOST_VALUE;

afterEach(() => {
	if (originalOpenAIKey === undefined) delete process.env.OPENAI_API_KEY;
	else process.env.OPENAI_API_KEY = originalOpenAIKey;
	if (originalGitHubToken === undefined) delete process.env.GITHUB_TOKEN;
	else process.env.GITHUB_TOKEN = originalGitHubToken;
	if (originalHostValue === undefined) delete process.env.FLOAT_TEST_HOST_VALUE;
	else process.env.FLOAT_TEST_HOST_VALUE = originalHostValue;
});

describe('Sandbox launcher environment isolation', () => {
	it('does not inherit host credentials or arbitrary variables', () => {
		process.env.OPENAI_API_KEY = 'test-host-secret';
		process.env.GITHUB_TOKEN = 'test-github-token';
		process.env.FLOAT_TEST_HOST_VALUE = 'must-not-pass';
		const env = createSandboxLauncherEnvironment({ FLOAT_EXTENSION_ID: 'test.extension' });
		expect(env.FLOAT_EXTENSION_ID).toBe('test.extension');
		expect(env).not.toHaveProperty('OPENAI_API_KEY');
		expect(env).not.toHaveProperty('GITHUB_TOKEN');
		expect(env).not.toHaveProperty('FLOAT_TEST_HOST_VALUE');
	});

	it('does not accept Job Object-only execution as Tier 3 isolation', async () => {
		const result = await new WindowsJobObjectLauncher().checkSupport();
		expect(result.supported).toBe(false);
		expect(result.reason).toContain('AppContainer isolation is required');
	});
});

const fs = require('fs');
let code = fs.readFileSync('src/features/shell/AppShell.tsx', 'utf8');

code = code.replace(
  /<div className="flex-1 min-h-0 relative">\s*<EditorArea \/>\s*<\/div>/,
  `<div className="flex-1 min-h-0 relative">
            {activeWorkspace === 'code' && <EditorArea />}
            {activeWorkspace === 'evals' && <EvalsWorkspace />}
            {activeWorkspace === 'agents' && <AgentsWorkspace />}
          </div>`
);

if (!code.includes('AgentsWorkspace')) {
  code = `import { AgentsWorkspace } from '../agents/AgentsWorkspace';\n` + code;
}

fs.writeFileSync('src/features/shell/AppShell.tsx', code);

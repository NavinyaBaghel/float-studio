import { v4 as uuidv4 } from 'uuid';

class AgentOrchestrator {
  private tasks = new Map<string, any>();
  private events = new Map<string, any[]>();
  private approvals = new Map<string, any>();

  createTask(taskData: any) {
    const taskId = uuidv4();
    const task = {
      ...taskData,
      id: taskId,
      status: 'QUEUED',
      progress: 0,
      createdAt: Date.now(),
      updatedAt: Date.now()
    };
    this.tasks.set(taskId, task);
    this.events.set(taskId, [{
      id: uuidv4(),
      taskId,
      agentId: task.assignedAgentId,
      type: 'task_started',
      message: `Task queued for agent ${task.assignedAgentId}`,
      timestamp: Date.now()
    }]);

    // Simulate taking the task off the queue
    setTimeout(() => this.processTask(taskId), 1000);
    return task;
  }

  private async processTask(taskId: string) {
    const task = this.tasks.get(taskId);
    if (!task || task.status === 'CANCELLED') return;

    this.updateTaskStatus(taskId, 'PLANNING', 10);
    this.logEvent(taskId, 'agent_started', 'Agent is analyzing the request and planning actions.');
    
    await new Promise(resolve => setTimeout(resolve, 2000));
    if (this.tasks.get(taskId)?.status === 'PAUSED' || this.tasks.get(taskId)?.status === 'CANCELLED') return;
    
    if (task.assignedAgentId === 'main-agent') {
      this.logEvent(taskId, 'agent_progress', 'Main Agent is delegating tasks.');
      
      const subtask1 = this.createTask({
        name: `[Sub-task] UI Implementation for: ${task.name}`,
        description: 'Implement the frontend components.',
        assignedAgentId: 'ui-agent',
        modelId: 'gemini-3.5-pro',
        parentTaskId: taskId,
        context: { files: [], objectives: [] }
      });

      const subtask2 = this.createTask({
        name: `[Sub-task] Backend Integration for: ${task.name}`,
        description: 'Implement the backend APIs and logic.',
        assignedAgentId: 'backend-agent',
        modelId: 'gpt-6-astra',
        parentTaskId: taskId,
        context: { files: [], objectives: [] }
      });
      
      this.updateTaskStatus(taskId, 'EXECUTING', 40);
      
      // Wait for subtasks to finish (in a real system this would be event-driven)
      let subtasksFinished = false;
      while (!subtasksFinished) {
        if (this.tasks.get(taskId)?.status === 'PAUSED' || this.tasks.get(taskId)?.status === 'CANCELLED') return;
        await new Promise(resolve => setTimeout(resolve, 1000));
        const st1 = this.tasks.get(subtask1.id);
        const st2 = this.tasks.get(subtask2.id);
        if (st1 && st2 && st1.status === 'COMPLETED' && st2.status === 'COMPLETED') {
           subtasksFinished = true;
        }
      }
      this.logEvent(taskId, 'agent_progress', 'Sub-agents completed their tasks. Reviewing results.');
    } else {
      this.updateTaskStatus(taskId, 'EXECUTING', 30);
      this.logEvent(taskId, 'agent_progress', 'Agent is executing requested changes.');
      await new Promise(resolve => setTimeout(resolve, 3000));
    }

    if (this.tasks.get(taskId)?.status === 'PAUSED' || this.tasks.get(taskId)?.status === 'CANCELLED') return;
    
    this.updateTaskStatus(taskId, 'VALIDATING', 80);
    this.logEvent(taskId, 'validation_started', 'Validating changes before completion.');
    
    await new Promise(resolve => setTimeout(resolve, 1500));
    
    this.updateTaskStatus(taskId, 'COMPLETED', 100);
    this.logEvent(taskId, 'task_completed', 'Task completed successfully.');
  }

  updateTaskStatus(taskId: string, status: string, progress?: number) {
    const task = this.tasks.get(taskId);
    if (task) {
      task.status = status;
      if (progress !== undefined) task.progress = Math.max(task.progress, progress);
      task.updatedAt = Date.now();
      this.tasks.set(taskId, task);
    }
  }

  logEvent(taskId: string, type: string, message: string, payload?: any) {
    const task = this.tasks.get(taskId);
    const event = {
      id: uuidv4(),
      taskId,
      agentId: task?.assignedAgentId,
      type,
      message,
      timestamp: Date.now(),
      payload
    };
    if (!this.events.has(taskId)) {
      this.events.set(taskId, []);
    }
    this.events.get(taskId)?.push(event);
  }

  getTask(taskId: string) {
    return this.tasks.get(taskId);
  }

  getTasks() {
    return Array.from(this.tasks.values());
  }

  getEvents(taskId: string) {
    return this.events.get(taskId) || [];
  }
  
  getAllEvents() {
    const all = [];
    for (const taskEvents of this.events.values()) {
      all.push(...taskEvents);
    }
    return all.sort((a, b) => a.timestamp - b.timestamp);
  }
}

export const orchestrator = new AgentOrchestrator();

export function setupAgentOrchestratorRoutes(app: any) {
  app.post('/api/agents/tasks', (req: any, res: any) => {
    const task = orchestrator.createTask(req.body);
    res.json(task);
  });

  app.get('/api/agents/tasks/:id', (req: any, res: any) => {
    const task = orchestrator.getTask(req.params.id);
    if (task) res.json(task);
    else res.status(404).json({ error: 'Not found' });
  });

  app.get('/api/agents/tasks', (req: any, res: any) => {
    res.json(orchestrator.getTasks());
  });

  app.get('/api/agents/events', (req: any, res: any) => {
    res.json(orchestrator.getAllEvents());
  });

  app.get('/api/agents/tasks/:id/events', (req: any, res: any) => {
    res.json(orchestrator.getEvents(req.params.id));
  });

  app.post('/api/agents/tasks/:id/pause', (req: any, res: any) => {
    orchestrator.updateTaskStatus(req.params.id, 'PAUSED');
    res.json({ success: true });
  });

  app.post('/api/agents/tasks/:id/resume', (req: any, res: any) => {
    orchestrator.updateTaskStatus(req.params.id, 'QUEUED');
    // We would re-initiate the loop here
    res.json({ success: true });
  });

  app.post('/api/agents/tasks/:id/cancel', (req: any, res: any) => {
    orchestrator.updateTaskStatus(req.params.id, 'CANCELLED');
    res.json({ success: true });
  });
}

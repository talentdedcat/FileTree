import { startFileTreeApp } from './app.js';
import { createMcpTransport } from './transport_mcp.js';

void startFileTreeApp(createMcpTransport());

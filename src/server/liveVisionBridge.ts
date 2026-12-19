import type http from 'node:http';
import type { Duplex } from 'node:stream';
import {
  Behavior,
  FunctionDeclaration,
  InteractionStatus,
  LiveServerMessage,
  Modality,
  ThinkingLevel,
  Type,
} from '@google/genai';
import { WebSocket, WebSocketServer } from 'ws';
import { detectLanguage } from '../engine/languageDetector';
import {
  LIVE_VISION_MODEL,
  buildLiveVisionSystemInstruction,
  formatLiveToolSummary,
  normalizeLiveVisionConfig,
  parseClientLiveMessage,
} from '../engine/liveVisionEngine';
import { retrieveRelevantMemories } from '../engine/memoryEngine';
import { indexMemoryVector } from '../engine/semanticVectorEngine';
import { timingSafeTokenMatch } from '../engine/securityCrypto';
import { MemoryItem } from '../engine/types';
import { normalizeVoicePreset } from '../engine/voiceNlpEngine';
import { formatReadableGeminiError, liveAi } from './geminiService';
import { gatherPreInferenceWebContext } from './liveWebSearch';
import { omegaxStore } from './store';

type LiveSession = Awaited<ReturnType<NonNullable<typeof liveAi>['live']['connect']>>;

function sendJson(ws: WebSocket, payload: Record<string, unknown>) {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

function isTrustedUpgradeRequest(req: http.IncomingMessage): { ok: boolean; reason?: string } {
  const originHeader = req.headers.origin;
  if (originHeader) {
    try {
      const originUrl = new URL(originHeader);
      const hostHeader = req.headers.host ?? '';
      const trusted =
        originUrl.host === hostHeader ||
        originUrl.hostname === 'localhost' ||
        originUrl.hostname === '127.0.0.1' ||
        originUrl.hostname.endsWith('.googleusercontent.com') ||
        originUrl.hostname.endsWith('.run.app') ||
        originUrl.hostname.endsWith('.google.com');
      if (!trusted) {
        return { ok: false, reason: 'Untrusted WebSocket origin.' };
      }
    } catch {
      return { ok: false, reason: 'Malformed Origin header.' };
    }
  }

  const configuredToken = process.env.OMEGAX_API_TOKEN?.trim();
  if (configuredToken) {
    const authHeader = req.headers.authorization;
    const provided = authHeader?.startsWith('Bearer ') ? authHeader.slice(7).trim() : undefined;
    if (!timingSafeTokenMatch(provided, configuredToken)) {
      return { ok: false, reason: 'Unauthorized WebSocket token.' };
    }
  }

  return { ok: true };
}

function buildLiveVisionTools(permissions: ReturnType<typeof omegaxStore.getState>['permissions']): FunctionDeclaration[] {
  const declarations: FunctionDeclaration[] = [
    {
      name: 'recallUserMemory',
      description:
        'Searches OMEGAX personal long-term memory (notes, preferences, hardware specs, medicines, or past saved objects) matching the query.',
      behavior: Behavior.NON_BLOCKING,
      parameters: {
        type: Type.OBJECT,
        properties: {
          query: {
            type: Type.STRING,
            description: 'Short keywords describing the object, preference, or memory to look up.',
          },
        },
        required: ['query'],
      },
    },
  ];

  if (permissions.webSearchGrounding !== false) {
    declarations.push({
      name: 'searchLiveWeb',
      description:
        'Looks up live public web facts, technical specs, definitions, or product details when the user asks about something seen on camera.',
      behavior: Behavior.NON_BLOCKING,
      parameters: {
        type: Type.OBJECT,
        properties: {
          query: {
            type: Type.STRING,
            description: 'Concise search query for the visible object or question.',
          },
        },
        required: ['query'],
      },
    });
  }

  if (permissions.memoryEnabled !== false) {
    declarations.push({
      name: 'saveVisualObservation',
      description:
        'Saves a verified visual observation from the live camera to OMEGAX long-term memory when the user asks to remember or save it.',
      behavior: Behavior.NON_BLOCKING,
      parameters: {
        type: Type.OBJECT,
        properties: {
          title: {
            type: Type.STRING,
            description: 'Short title (3-7 words) for the saved visual note.',
          },
          summary: {
            type: Type.STRING,
            description: 'Accurate concise description or reading observed on camera.',
          },
        },
        required: ['title', 'summary'],
      },
    });
  }

  return declarations;
}

async function executeLiveToolCall(params: {
  name: string;
  args: Record<string, unknown>;
  clientWs: WebSocket;
}): Promise<Record<string, unknown>> {
  const { name, args, clientWs } = params;
  const state = omegaxStore.getState();

  if (name === 'recallUserMemory') {
    const query = typeof args.query === 'string' ? args.query.trim() : '';
    if (!query) {
      return { matches: [], note: 'Empty query provided.' };
    }
    const hits = retrieveRelevantMemories(query, state.memories, {
      limit: 4,
    }).filter((h) => h.score >= 0.08 && !h.item.encrypted && !h.item.sensitive);

    if (hits.length === 0) {
      return { matches: [], note: 'No matching saved memories found.' };
    }
    return {
      matches: hits.map((h) => ({
        title: h.item.title,
        category: h.item.category,
        content: h.item.content.slice(0, 320),
      })),
    };
  }

  if (name === 'searchLiveWeb') {
    if (state.permissions.webSearchGrounding === false) {
      return { error: 'Live web search is disabled in OMEGAX Settings.' };
    }
    const query = typeof args.query === 'string' ? args.query.trim() : '';
    if (!query) {
      return { error: 'No search query provided.' };
    }
    const language = detectLanguage(query);
    const webCtx = await Promise.race([
      gatherPreInferenceWebContext({ query, language }),
      new Promise<null>((resolve) => setTimeout(() => resolve(null), 8000)),
    ]);

    if (!webCtx) {
      return { note: 'Live web lookup timed out; answer using direct visual evidence only and avoid guessing unverified facts.' };
    }

    const snippets = [
      ...webCtx.wikiHits.slice(0, 2).map((w) => `${w.title}: ${w.snippet.slice(0, 220)}`),
      ...webCtx.webHits.slice(0, 3).map((r) => `${r.title} (${r.engine}): ${r.snippet.slice(0, 220)}`),
      ...webCtx.publicPages.slice(0, 1).filter((p) => p.ok && p.excerpt).map((p) => `${p.title || p.url}: ${(p.excerpt ?? '').slice(0, 240)}`),
      ...(webCtx.ddgHit ? [`${webCtx.ddgHit.heading}: ${webCtx.ddgHit.abstractText}`] : []),
    ].filter(Boolean);

    return {
      connectorsUsed: webCtx.connectorsUsed,
      findings: snippets.slice(0, 5),
      verificationPosture: webCtx.verification?.posture,
      sources: webCtx.sources.slice(0, 4).map((s) => ({ title: s.title, url: s.url })),
    };
  }

  if (name === 'saveVisualObservation') {
    if (state.permissions.memoryEnabled === false) {
      return { saved: false, error: 'Memory persistence is disabled in OMEGAX Settings.' };
    }
    const title = typeof args.title === 'string' && args.title.trim() ? args.title.trim().slice(0, 90) : 'Live Vision Note';
    const summary = typeof args.summary === 'string' ? args.summary.trim().slice(0, 600) : '';
    if (!summary) {
      return { saved: false, error: 'Summary text was empty.' };
    }
    const normalizedSummary = summary.toLowerCase().replace(/\s+/g, ' ');
    const duplicate = state.memories.find(
      (m) =>
        m.tags?.includes('live-vision') &&
        m.content.toLowerCase().replace(/\s+/g, ' ') === normalizedSummary
    );
    if (duplicate) {
      return { saved: true, deduplicated: true, id: duplicate.id, title: duplicate.title };
    }
    const now = new Date().toISOString();
    const saved: MemoryItem = {
      id: `mem-livevis-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      category: 'knowledge',
      layer: 'knowledge',
      title,
      content: summary,
      tags: ['live-vision', 'auto-captured'],
      importance: 4,
      approved: true,
      revisions: [],
      createdAt: now,
      updatedAt: now,
    };
    state.memories = [saved, ...state.memories];
    indexMemoryVector(saved, 'knowledge');
    omegaxStore.addAuditLog({
      action: 'memory_create',
      actor: 'user',
      status: 'allowed',
      detail: `Saved Live Vision observation "${saved.title}" via live voice/vision tool.`,
    });
    omegaxStore.save();
    sendJson(clientWs, { type: 'memory_saved', title: saved.title, id: saved.id });
    return { saved: true, id: saved.id, title: saved.title };
  }

  return { error: `Unknown live tool "${name}".` };
}

export function attachLiveVisionWebSocket(httpServer: http.Server): WebSocketServer {
  const wss = new WebSocketServer({ noServer: true, maxPayload: 1024 * 1024 });

  httpServer.on('upgrade', (request: http.IncomingMessage, socket: Duplex, head: Buffer) => {
    try {
      const reqUrl = new URL(request.url || '/', `http://${request.headers.host || 'localhost'}`);
      if (reqUrl.pathname !== '/api/vision/live-ws') {
        return; // Leave other upgrade paths untouched
      }

      const authCheck = isTrustedUpgradeRequest(request);
      if (!authCheck.ok) {
        socket.write('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n');
        socket.destroy();
        return;
      }

      wss.handleUpgrade(request, socket, head, (clientWs) => {
        wss.emit('connection', clientWs, request);
      });
    } catch {
      socket.destroy();
    }
  });

  wss.on('connection', async (clientWs: WebSocket, request: http.IncomingMessage) => {
    const state = omegaxStore.getState();

    if (state.permissions.visionAnalysis === false) {
      sendJson(clientWs, {
        type: 'error',
        message: 'Computer Vision & OCR is disabled in Settings. Enable it to use Live Vision.',
      });
      clientWs.close(1008, 'Vision disabled');
      return;
    }

    if (state.routerConfig.offlineMode || !liveAi) {
      sendJson(clientWs, {
        type: 'error',
        message:
          'Live Computer Vision requires GEMINI_API_KEY configured and Offline Mode turned off.',
      });
      clientWs.close(1008, 'Live AI unavailable');
      return;
    }

    const reqUrl = new URL(request.url || '/', `http://${request.headers.host || 'localhost'}`);
    const requestedVoice = reqUrl.searchParams.get('voice');
    let sessionConfig = normalizeLiveVisionConfig({
      language: reqUrl.searchParams.get('language') as never,
      focus: reqUrl.searchParams.get('focus') as never,
      proactive: reqUrl.searchParams.get('proactive') === '1',
      thinkingDepth: reqUrl.searchParams.get('thinkingDepth') as never,
      voiceName: normalizeVoicePreset(requestedVoice, normalizeVoicePreset(state.voicePreferences?.voice, 'Zephyr')),
    });

    const mappedThinkingLevel =
      sessionConfig.thinkingDepth === 'deep'
        ? ThinkingLevel.HIGH
        : sessionConfig.thinkingDepth === 'fast'
          ? ThinkingLevel.LOW
          : ThinkingLevel.MEDIUM;

    const functionDeclarations = buildLiveVisionTools(state.permissions);
    let liveSession: LiveSession | null = null;
    let closedByClient = false;
    let lastVideoAcceptedAt = 0;

    const cleanupSession = () => {
      if (liveSession) {
        try {
          liveSession.close();
        } catch {
          // Ignore close errors
        }
        liveSession = null;
      }
    };

    clientWs.on('close', () => {
      closedByClient = true;
      cleanupSession();
    });

    clientWs.on('error', () => {
      closedByClient = true;
      cleanupSession();
    });

    try {
      liveSession = await liveAi.live.connect({
        model: LIVE_VISION_MODEL,
        config: {
          responseModalities: [Modality.AUDIO],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: { voiceName: sessionConfig.voiceName },
            },
          },
          thinkingConfig: {
            thinkingLevel: mappedThinkingLevel,
          },
          tools: functionDeclarations.length > 0 ? [{ functionDeclarations }] : undefined,
          inputAudioTranscription: {},
          outputAudioTranscription: {},
          ...(sessionConfig.proactive
            ? { proactivity: { proactiveAudio: true, proactiveVideo: true } }
            : {}),
          systemInstruction: buildLiveVisionSystemInstruction(sessionConfig),
        },
        callbacks: {
          onopen: () => {
            sendJson(clientWs, {
              type: 'ready',
              model: LIVE_VISION_MODEL,
              voice: sessionConfig.voiceName,
              thinkingDepth: sessionConfig.thinkingDepth,
              toolsEnabled: functionDeclarations.map((f) => f.name),
            });
          },
          onmessage: (message: LiveServerMessage) => {
            const toolCalls = message.toolCall?.functionCalls ?? [];
            if (toolCalls.length > 0 && liveSession && !closedByClient) {
              const activeSession = liveSession;
              void (async () => {
                for (const call of toolCalls) {
                  const callName = call.name || 'unknown_tool';
                  const callArgs = (call.args ?? {}) as Record<string, unknown>;
                  const detail = formatLiveToolSummary(callName, callArgs);
                  sendJson(clientWs, {
                    type: 'tool_call',
                    id: call.id,
                    name: callName,
                    detail,
                    status: 'running',
                  });

                  let responsePayload: Record<string, unknown>;
                  try {
                    responsePayload = await executeLiveToolCall({
                      name: callName,
                      args: callArgs,
                      clientWs,
                    });
                  } catch (err) {
                    responsePayload = {
                      error: err instanceof Error ? err.message : 'Tool execution failed.',
                    };
                  }

                  sendJson(clientWs, {
                    type: 'tool_call',
                    id: call.id,
                    name: callName,
                    detail,
                    status: 'done',
                  });

                  if (!closedByClient && call.id && call.name && liveSession === activeSession) {
                    try {
                      activeSession.sendToolResponse({
                        functionResponses: [
                          {
                            id: call.id,
                            name: call.name,
                            response: { result: responsePayload },
                            // Strictly omit `scheduling` when thinkingLevel is LOW/MEDIUM/HIGH
                          },
                        ],
                      });
                    } catch {
                      // Session closed concurrently while tool call finished
                    }
                  }
                }
              })();
            }

            const content = message.serverContent;
            if (!content) return;

            if (content.interactionStatus === InteractionStatus.IN_PROGRESS) {
              sendJson(clientWs, { type: 'interaction_status', status: 'in_progress' });
            } else if (content.interactionStatus === InteractionStatus.IDLE) {
              sendJson(clientWs, { type: 'interaction_status', status: 'idle' });
            }

            if (content.inputTranscription?.text) {
              sendJson(clientWs, {
                type: 'input_transcript',
                text: content.inputTranscription.text,
              });
            }

            if (content.outputTranscription?.text) {
              sendJson(clientWs, {
                type: 'output_transcript',
                text: content.outputTranscription.text,
              });
            }

            for (const part of content.modelTurn?.parts ?? []) {
              if (part.inlineData?.data) {
                sendJson(clientWs, {
                  type: 'audio',
                  data: part.inlineData.data,
                });
              }
            }

            if (content.interrupted) {
              sendJson(clientWs, { type: 'interrupted' });
            }

            if (content.turnComplete) {
              sendJson(clientWs, { type: 'turn_complete' });
            }
          },
          onerror: (ev: { message?: string } | ErrorEvent) => {
            const rawErr = ev && typeof ev === 'object' && 'message' in ev ? ev.message : ev;
            const errMsg = formatReadableGeminiError(
              rawErr,
              'Live Vision session encountered an upstream error.'
            );
            sendJson(clientWs, { type: 'error', message: errMsg });
          },
          onclose: (ev: { reason?: string; code?: number }) => {
            if (!closedByClient && clientWs.readyState === WebSocket.OPEN) {
              if (ev?.reason && ev.code && ev.code !== 1000) {
                sendJson(clientWs, {
                  type: 'error',
                  message: formatReadableGeminiError(ev.reason, `Live session closed (${ev.code}).`),
                });
              }
              clientWs.close(1000, 'Upstream Live session closed');
            }
          },
        },
      });

      if (closedByClient) {
        cleanupSession();
        return;
      }

      omegaxStore.addAuditLog({
        action: 'vision_analyze',
        actor: 'user',
        status: 'allowed',
        detail: `Started Live Computer Vision session (${LIVE_VISION_MODEL}, lang=${sessionConfig.language}, focus=${sessionConfig.focus}, proactive=${sessionConfig.proactive}, tools=${functionDeclarations.length}).`,
      });

      clientWs.on('message', (raw) => {
        if (!liveSession || closedByClient) return;
        const msg = parseClientLiveMessage(raw.toString());
        if (!msg) return;

        try {
          if (msg.type === 'audio') {
            liveSession.sendRealtimeInput({
              audio: { data: msg.data, mimeType: 'audio/pcm;rate=16000' },
            });
          } else if (msg.type === 'video') {
            const now = Date.now();
            if (now - lastVideoAcceptedAt < 850) {
              return; // Server-side guard to keep video streaming <= ~1 FPS
            }
            lastVideoAcceptedAt = now;
            liveSession.sendRealtimeInput({
              video: { data: msg.data, mimeType: 'image/jpeg' },
            });
          } else if (msg.type === 'text') {
            liveSession.sendRealtimeInput({ text: msg.text });
          } else if (msg.type === 'config') {
            sessionConfig = normalizeLiveVisionConfig({
              ...sessionConfig,
              language: msg.language ?? sessionConfig.language,
              focus: msg.focus ?? sessionConfig.focus,
              proactive: msg.proactive ?? sessionConfig.proactive,
              thinkingDepth: msg.thinkingDepth ?? sessionConfig.thinkingDepth,
            });
            liveSession.sendContextUpdate({
              systemInstruction: buildLiveVisionSystemInstruction(sessionConfig),
            });
          }
        } catch (err) {
          sendJson(clientWs, {
            type: 'error',
            message: formatReadableGeminiError(err, 'Failed to stream live audio/video frame.'),
          });
        }
      });
    } catch (err) {
      sendJson(clientWs, {
        type: 'error',
        message: formatReadableGeminiError(err, 'Unable to start Gemini Live Vision session.'),
      });
      clientWs.close(1011, 'Live connect failed');
    }
  });

  return wss;
}

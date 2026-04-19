import { useState, useRef, useEffect } from "react";
import { Send, Bot, User, Loader2, Minimize2, Maximize2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import ReactMarkdown from "react-markdown";

interface Message {
  role: "user" | "assistant";
  content: string;
}

interface Props {
  scanId: string;
  onClose: () => void;
}

const OracleChat = ({ scanId, onClose }: Props) => {
  const [messages, setMessages] = useState<Message[]>([
    { role: "assistant", content: "I am the Aegis Oracle. I have indexed the repository's logic. Ask me anything about the architecture, security, or data flow." }
  ]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages]);

  const handleSend = async () => {
    if (!input.trim() || loading) return;

    const userMsg = input.trim();
    setInput("");
    setMessages(prev => [...prev, { role: "user", content: userMsg }]);
    setLoading(true);

    try {
      const response = await fetch(`http://${window.location.hostname}:3001/api/chat/${scanId}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ 
          message: userMsg,
          history: messages.map(m => ({ role: m.role, content: m.content }))
        })
      });

      if (!response.ok) throw new Error("Oracle Desync");
      const data = await response.json();
      setMessages(prev => [...prev, { role: "assistant", content: data.response }]);
    } catch (err) {
      setMessages(prev => [...prev, { role: "assistant", content: "Error: Could not reach the Sovereign Brain. Check backend sync." }]);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed right-6 bottom-24 w-[400px] h-[580px] bg-card/90 backdrop-blur-2xl border border-primary/30 rounded-2xl shadow-[0_0_50px_rgba(0,0,0,0.5)] flex flex-col z-50 overflow-hidden animate-in slide-in-from-right-8 duration-300">
      {/* Header */}
      <div className="p-4 border-b border-primary/20 bg-primary/5 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <div className="w-2 h-2 rounded-full bg-secondary animate-pulse" />
          <span className="font-display uppercase text-[10px] tracking-widest text-primary/80 font-bold">Aegis Oracle // AI Q&A</span>
        </div>
        <Button variant="ghost" size="icon" onClick={onClose} className="h-6 w-6 text-muted-foreground hover:text-primary transition-colors">
          <X className="w-4 h-4" />
        </Button>
      </div>

      {/* Messages */}
      <div ref={scrollRef} className="flex-1 overflow-y-auto p-4 space-y-4 font-mono text-[11px] scrollbar-thin scrollbar-thumb-primary/20">
        {messages.map((m, i) => (
          <div key={i} className={`flex gap-3 ${m.role === "user" ? "justify-end" : "justify-start"}`}>
            {m.role === "assistant" && (
              <div className="w-6 h-6 rounded bg-primary/20 flex items-center justify-center border border-primary/30 shrink-0">
                <Bot className="w-3.5 h-3.5 text-primary" />
              </div>
            )}
            <div className={`max-w-[85%] rounded-xl border ${
              m.role === "user" 
                ? "bg-primary text-background border-primary/50 rounded-tr-none" 
                : "bg-background/40 border-primary/20 rounded-tl-none text-primary/90"
            }`}>
               <div className={`p-3 prose prose-xs leading-relaxed ${m.role === "user" ? "prose-invert brightness-200" : "prose-invert"}`}>
                  <ReactMarkdown>
                    {m.content}
                  </ReactMarkdown>
               </div>
            </div>
            {m.role === "user" && (
              <div className="w-6 h-6 rounded bg-secondary/20 flex items-center justify-center border border-secondary/30 shrink-0">
                <User className="w-3.5 h-3.5 text-secondary" />
              </div>
            )}
          </div>
        ))}
        {loading && (
          <div className="flex gap-3 justify-start animate-pulse">
            <div className="w-6 h-6 rounded bg-primary/20 flex items-center justify-center border border-primary/30 shrink-0">
              <Loader2 className="w-3.5 h-3.5 text-primary animate-spin" />
            </div>
            <div className="bg-background/40 border border-primary/10 p-3 rounded-xl rounded-tl-none italic text-muted-foreground">
              Synthesizing response from neural node...
            </div>
          </div>
        )}
      </div>

      {/* Input */}
      <div className="p-4 border-t border-primary/20 bg-background/40">
        <div className="relative flex gap-2">
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && handleSend()}
            placeholder="Query the Oracle..."
            className="flex-1 bg-background/60 border border-primary/20 rounded-lg px-4 py-2.5 text-[11px] font-mono focus:outline-none focus:ring-1 focus:ring-primary/50 transition-all"
          />
          <Button 
            size="icon" 
            onClick={handleSend} 
            disabled={loading || !input.trim()}
            className="bg-primary text-background hover:bg-primary/90 shrink-0 transition-transform active:scale-95"
          >
            <Send className="w-4 h-4" />
          </Button>
        </div>
        <div className="mt-2 text-[8px] font-mono text-muted-foreground opacity-40 uppercase tracking-widest text-center">
          Powered by Llama-3.3-70B // Groq LPU Deceleration: Off
        </div>
      </div>
    </div>
  );
};

export default OracleChat;

import { useState, useEffect, useRef, useMemo } from "react";
import { StitchService } from "../services/stitch";
import { supabase } from '../services/supabaseClient';
import { AnimatedSearch, AnimatedRadar, AnimatedSweep, AnimatedSend } from './AnimatedSVGs';
import "./MessagesPanel.css";

export function MessagesPanel({ user, preSelectContact, clientMode }) {
  const [messages, setMessages] = useState([]);
  const [notifications, setNotifications] = useState([]);
  const [fleet, setFleet] = useState([]);
  const [channels, setChannels] = useState([]);
  const [selectedContact, setSelectedContact] = useState(preSelectContact || null); // null = no chat open
  const [newMessage, setNewMessage] = useState("");
  const [selectedReport, setSelectedReport] = useState(null);
  const [showChannelModal, setShowChannelModal] = useState(false);
  const [newChannelName, setNewChannelName] = useState("");
  const [newGroupMembers, setNewGroupMembers] = useState([]);
  const [newGroupMemberSearch, setNewGroupMemberSearch] = useState("");
  const [fleetSearch, setFleetSearch] = useState("");
  const [isTyping, setIsTyping] = useState(false);
  const [showEmojis, setShowEmojis] = useState(false);
  const [addingUserNotif, setAddingUserNotif] = useState(null);
  const [showSettingsMenu, setShowSettingsMenu] = useState(false);
  const [showAddMemberModal, setShowAddMemberModal] = useState(false);
  const [memberSearchText, setMemberSearchText] = useState("");
  const [customMemberInput, setCustomMemberInput] = useState("");
  const [viewingPhoto, setViewingPhoto] = useState(null);
  const [messagesCache, setMessagesCache] = useState({});
  const [selectedFile, setSelectedFile] = useState(null);
  const [unreadCounts, setUnreadCounts] = useState({});
  const [typingUsers, setTypingUsers] = useState({});
  const [isRecording, setIsRecording] = useState(false);
  const [mediaRecorder, setMediaRecorder] = useState(null);
  const [aiSummary, setAiSummary] = useState(null);
  const [isSummarizing, setIsSummarizing] = useState(false);
  const [showPinnedOnly, setShowPinnedOnly] = useState(false);
  const [chatSearchQuery, setChatSearchQuery] = useState("");
  const [onlineUsers, setOnlineUsers] = useState([]);
  const [isPriority, setIsPriority] = useState(false);
  const [priorityAlert, setPriorityAlert] = useState(null);
  const messagesEndRef = useRef(null);
  const scrollContainerRef = useRef(null);
  const emojiPickerRef = useRef(null);
  const fileInputRef = useRef(null);
  const groupImageInputRef = useRef(null);

  const formatLastSeen = (dateStr) => {
    if (!dateStr) return "Offline";
    const date = new Date(dateStr);
    const now = new Date();
    const diff = Math.floor((now - date) / 1000);

    if (diff < 60) return "Just now";
    if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
    if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
    return date.toLocaleDateString([], { month: "short", day: "numeric" });
  };

  const isAdmin = user?.role === "admin";

  useEffect(() => {
    const fetchData = async () => {
      try {
        const targetKey = selectedContact?.isChannel ? selectedContact.id : selectedContact?.name;
        const [msgs, notifs, fleetMembers, loadedChannels] = await Promise.all([
          StitchService.getMessages(
            user?.role,
            user?.name,
            targetKey,
          ),
          StitchService.getNotifications(),
          StitchService.getFleetMembers(),
          StitchService.getChannels()
        ]);

        const processedMsgs = msgs.filter(m => m.sender !== "April" && m.type !== 'avatar_link');
        const filteredNotifs = notifs.filter(
          (n) => n.title && !n.title.includes("April Intelligence"),
        );

        setMessages(processedMsgs);
        setMessagesCache(prev => ({ ...prev, [targetKey]: processedMsgs }));
        setNotifications(filteredNotifs);
        setFleet(fleetMembers || []);
        setChannels(loadedChannels || []);

        // Update local channel data if we see new avatars in messages
        const avatarMsgs = msgs.filter(m => m.type === 'avatar_link');
        avatarMsgs.forEach(m => {
            const chanId = m.recipient;
            setChannels(prev => prev.map(c => c.id === chanId ? { ...c, avatar: m.fileData } : c));
            if (selectedContact?.id === chanId) {
               setSelectedContact(prev => ({ ...prev, avatar: m.fileData }));
            }
        });

        const myIdentities = [user?.name, user?.role === 'admin' ? 'Admin' : 'admin'].filter(Boolean);
        const myChannels = (loadedChannels || []).filter(c => 
          c.isPublic || (c.members && c.members.some(m => m.trim().toLowerCase() === user?.name?.trim().toLowerCase()))
        ).map(c => c.id);
        const allTargets = [...myIdentities, ...myChannels];
        
        if (allTargets.length > 0) {
          try {
            const { data: unreadData } = await supabase.from('messages')
              .select('sender, recipient, timestamp')
              .eq('status', 'unread')
              .in('recipient', allTargets)
              .neq('sender', user?.name || '');
              
            const counts = {};
            const localChannelReads = JSON.parse(localStorage.getItem('stitch_channel_reads') || '{}');

            if (unreadData) {
              unreadData.forEach(msg => {
                 let key = msg.recipient.startsWith('channel_') ? msg.recipient : msg.sender;
                 if (key.startsWith('channel_') && localChannelReads[key]) {
                    if (new Date(msg.timestamp) <= new Date(localChannelReads[key])) return; 
                 }
                 counts[key] = (counts[key] || 0) + 1;
              });
            }
            setUnreadCounts(counts);
          } catch (e) {
            console.warn("[Stitch] unread fetch error:", e.message);
          }
        }

        if (user?.name) {
          await StitchService.recordUser(user);
          await StitchService.markMessagesAsRead(
            user.role,
            user.name,
            selectedContact?.isChannel ? selectedContact.id : selectedContact?.name,
          );
        }
      } catch (err) {
        console.error("[Stitch] fetchData error:", err);
      }
    };

    const runFetch = async () => {
      try {
        await fetchData();
      } catch (e) {
        console.error("[Stitch] FATAL fetchData error:", e);
      }
    };

    runFetch();

    // REAL-TIME SUBSCRIPTION
    const messageSubscription = supabase
      .channel('schema-db-changes')
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'messages' },
        (payload) => {
          const newMsg = payload.new;
          if (!newMsg || newMsg.sender === user?.name) return; // ignore own messages

          const currentKey = selectedContact?.isChannel ? selectedContact.id : selectedContact?.name;
          
          // Determine if this message belongs in the currently open chat
          const myAdminIdentities = user?.role === 'admin' 
            ? [user.name, 'Admin', 'admin'] 
            : [user?.name];

          const isChannelMsg = newMsg.recipient?.startsWith('channel_') || newMsg.recipient === 'general';
          const isDirectToMe = myAdminIdentities.includes(newMsg.recipient);
          const isChannelMsg_generalBroadcast = ['all', 'field', 'admin', 'General Channel'].includes(newMsg.recipient);

          // Is this message for the currently open chat?
          const isForThisChat = 
            newMsg.recipient === currentKey ||                                                          // exact channel/DM match
            (newMsg.sender === currentKey && isDirectToMe) ||                                          // they replied to me in this DM
            (currentKey === 'general' && (isChannelMsg_generalBroadcast || newMsg.recipient === 'general')); // general channel variants

          if (isForThisChat) {
            // Handle special system message for avatar updates selectively
            if (newMsg.type === 'avatar_link') {
               setChannels(prev => prev.map(c => c.id === newMsg.recipient ? { ...c, avatar: newMsg.fileData } : c));
               if (selectedContact?.id === newMsg.recipient) {
                 setSelectedContact(prev => ({ ...prev, avatar: newMsg.fileData }));
               }
               return; // don't add to message log
            }

            setMessages(prev => {
              if (prev.find(m => m.id === newMsg.id)) return prev;
              const newList = [...prev, newMsg];
              setMessagesCache(cache => ({ ...cache, [currentKey]: newList }));
              return newList;
            });
            return; 
          }

          // Even if not in this chat, we should still catch avatar updates globally
          if (newMsg.type === 'avatar_link') {
             setChannels(prev => prev.map(c => c.id === newMsg.recipient ? { ...c, avatar: newMsg.fileData } : c));
             return;
          }

          // Not in this chat — figure out which badge to increment
          // For channel messages: use the channel ID as the key
          if (isChannelMsg) {
            const chanKey = newMsg.recipient; // e.g. channel_abc or 'general'
            setUnreadCounts(prev => ({ ...prev, [chanKey]: (prev[chanKey] || 0) + 1 }));
          } else if (isChannelMsg_generalBroadcast) {
            setUnreadCounts(prev => ({ ...prev, general: (prev['general'] || 0) + 1 }));
          } else if (isDirectToMe) {
            // Direct message — key by sender so clicking their name clears it
            setUnreadCounts(prev => ({ ...prev, [newMsg.sender]: (prev[newMsg.sender] || 0) + 1 }));
          }
        }
      )
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'messages' },
        (payload) => {
          const updatedMsg = payload.new;
          setMessages(prev => prev.map(m => m.id === updatedMsg.id ? updatedMsg : m));
          
          // Also update cache
          const targetKey = selectedContact?.isChannel ? selectedContact.id : selectedContact?.name;
          setMessagesCache(prev => {
            const chatMsgs = prev[targetKey] || [];
            return {
              ...prev,
              [targetKey]: chatMsgs.map(m => m.id === updatedMsg.id ? updatedMsg : m)
            };
          });
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'channels' },
        (payload) => {
           const updatedChan = payload.new;
           if (payload.eventType === 'UPDATE') {
              setChannels(prev => prev.map(c => c.id === updatedChan.id ? updatedChan : c));
              if (selectedContact?.id === updatedChan.id) {
                 setSelectedContact({ ...updatedChan, isChannel: true });
              }
           } else if (payload.eventType === 'INSERT') {
              setChannels(prev => [...prev.filter(c => c.id !== updatedChan.id), updatedChan]);
           } else if (payload.eventType === 'DELETE') {
              setChannels(prev => prev.filter(c => c.id !== payload.old.id));
              if (selectedContact?.id === payload.old.id) setSelectedContact(null);
           }
        }
      )
      .subscribe();

    // PRESENCE SUBSCRIPTION
    const presenceChannel = supabase.channel('presence-fleet');
    
    presenceChannel
      .on('presence', { event: 'sync' }, () => {
        const newState = presenceChannel.presenceState();
        const onlineNames = Object.values(newState).flat().map(p => p.user);
        setOnlineUsers(onlineNames);
      })
      .on('presence', { event: 'join' }, ({ key, newPresences }) => {
        console.log('join', key, newPresences);
      })
      .on('presence', { event: 'leave' }, ({ key, leftPresences }) => {
        console.log('leave', key, leftPresences);
      })
      .subscribe(async (status) => {
        if (status === 'SUBSCRIBED') {
          await presenceChannel.track({ user: user?.name, online_at: new Date().toISOString() });
        }
      });

    const interval = setInterval(fetchData, 10000); // 10s fallback poll for missed realtime events

    // TYPING BROADCAST SUBSCRIPTION
    const typingChannel = supabase.channel('typing-status')
      .on('broadcast', { event: 'typing' }, ({ payload }) => {
        if (payload.user !== user?.name && payload.target === (selectedContact?.id || selectedContact?.name)) {
          setTypingUsers(prev => ({
            ...prev,
            [payload.user]: payload.isTyping
          }));
          // Auto-clear after 3 seconds of no updates
          if (payload.isTyping) {
            setTimeout(() => {
              setTypingUsers(prev => ({ ...prev, [payload.user]: false }));
            }, 3000);
          }
        }
      })
      .subscribe();

    return () => {
      supabase.removeChannel(messageSubscription);
      supabase.removeChannel(presenceChannel);
      supabase.removeChannel(typingChannel);
      clearInterval(interval);
    };
  }, [user, selectedContact]);

  const broadcastTyping = (isTyping) => {
    supabase.channel('typing-status').send({
      type: 'broadcast',
      event: 'typing',
      payload: { user: user.name, target: selectedContact?.id || selectedContact?.name, isTyping }
    });
  };

  const handleDeleteMessage = async (msgId) => {
    try {
      await supabase.from('messages').delete().eq('id', msgId);
      setMessages(prev => prev.filter(m => String(m.id) !== String(msgId)));
      const contactKey = selectedContact?.isChannel ? selectedContact.id : selectedContact?.name;
      setMessagesCache(prev => ({
        ...prev,
        [contactKey]: (prev[contactKey] || []).filter(m => String(m.id) !== String(msgId))
      }));
    } catch (err) {
      console.error('Failed to delete message:', err);
    }
  };

  const handleTogglePin = async (e, msgId, currentStatus) => {
    if (e) e.stopPropagation();
    try {
      await StitchService.togglePin(msgId, !currentStatus);
      const newStatus = !currentStatus;
      
      setMessages(prev => prev.map(m => String(m.id) === String(msgId) ? { ...m, is_pinned: newStatus } : m));
      
      const contactKey = selectedContact?.isChannel ? selectedContact.id : selectedContact?.name;
      setMessagesCache(prev => ({
        ...prev,
        [contactKey]: prev[contactKey]?.map(m => String(m.id) === String(msgId) ? { ...m, is_pinned: newStatus } : m)
      }));
    } catch (err) {
      console.error("Failed to toggle pin:", err);
    }
  };

  const handleGenerateSummary = async () => {
    setIsSummarizing(true);
    const summary = await StitchService.generateAISummary(messages);
    setAiSummary(summary);
    setIsSummarizing(false);
  };

  const handleToggleReaction = async (msgId, emoji) => {
    const msg = messages.find(m => m.id === msgId);
    if (!msg) return;
    
    const reactions = msg.reactions || {};
    if (reactions[emoji]?.includes(user?.name)) {
      reactions[emoji] = reactions[emoji].filter(u => u !== user?.name);
      if (reactions[emoji].length === 0) delete reactions[emoji];
    } else {
      reactions[emoji] = [...(reactions[emoji] || []), user?.name];
    }

    // Optimistic update
    setMessages(prev => prev.map(m => m.id === msgId ? { ...m, reactions } : m));
    
    // Save to DB
    await supabase.from('messages').update({ reactions }).eq('id', msgId);
  };

  const startRecording = () => {
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) {
      setAddingUserNotif("Voice input not supported. Try Chrome or Edge.");
      setTimeout(() => setAddingUserNotif(null), 3000);
      return;
    }

    const recognition = new SpeechRecognition();
    recognition.continuous = true;       // keep listening without stopping
    recognition.interimResults = true;   // show live partial results
    recognition.lang = 'en-US';

    let finalTranscript = newMessage; // start from whatever is already typed

    recognition.onresult = (event) => {
      let interim = '';
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const text = event.results[i][0].transcript;
        if (event.results[i].isFinal) {
          finalTranscript += text + ' ';
        } else {
          interim = text;
        }
      }
      // Show final + live interim in the input
      setNewMessage(finalTranscript + interim);
    };

    recognition.onerror = (e) => {
      console.warn('[Voice] SpeechRecognition error:', e.error);
      setIsRecording(false);
    };

    recognition.onend = () => {
      // Only update to final when actually stopped
      setNewMessage(finalTranscript.trim());
      setIsRecording(false);
    };

    recognition.start();
    setMediaRecorder(recognition); // reuse mediaRecorder state to hold reference
    setIsRecording(true);
  };

  const stopRecording = () => {
    if (mediaRecorder && mediaRecorder.stop) {
      mediaRecorder.stop();
      setIsRecording(false);
      setMediaRecorder(null);
    }
  };

  useEffect(() => {
    const container = scrollContainerRef.current;
    if (!container || !messagesEndRef.current) return;
    
    // Check if the user is near the bottom (within 250px)
    const isNearBottom = container.scrollHeight - container.scrollTop - container.clientHeight < 250;
    
    const lastMsg = messages[messages.length - 1];
    const isNewMessage = lastMsg && (!lastMsg.id || String(lastMsg.id).startsWith('optimistic-'));
    
    if (isNearBottom || isNewMessage) {
      messagesEndRef.current.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages.length, isTyping]); // Only watch length, not content changes like pinning

  useEffect(() => {
    // Always snap to bottom immediately when switching chats
    if (messagesEndRef.current) {
      messagesEndRef.current.scrollIntoView({ behavior: 'auto' });
    }
  }, [selectedContact]);

  useEffect(() => {
    const handleClickOutside = (event) => {
      if (
        emojiPickerRef.current &&
        !emojiPickerRef.current.contains(event.target)
      ) {
        setShowEmojis(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const emojis = ["😊", "👍", "👷", "✅", "⚠️", "🚨", "🔧", "🚰", "🏠", "📅", "📍", "🤝", "🚀", "📱"];

  const handleEmojiSelect = (emoji) => {
    setNewMessage((prev) => prev + emoji);
    setShowEmojis(false);
  };

  const handleSendMessage = async (e) => {
    if (e) e.preventDefault();
    if (!newMessage.trim() && !selectedFile) return;
    if (!selectedContact) return;

    if (clientMode) {
      // Internal message sending - bypassing native SMS app trigger as requested
      // The system should handle the actual SMS relay in the backend if configured
      console.log(`[Stitch] Routing message through internal hub to client phone: ${preSelectContact?.phone}`);
    }

    const recipient = selectedContact.isChannel ? selectedContact.id : selectedContact.name;
    const phone = preSelectContact?.phone || "";

    let content = newMessage.trim();
    if (clientMode) {
      content = "Office: " + content;
    }
    
    if (selectedFile && !content) {
      content = `[Attached ${selectedFile.fileType.startsWith("image/") ? "image" : "file"}]`;
    }

    const optimisticMsg = {
      id: 'optimistic-' + Date.now(),
      sender: user?.name || (isAdmin ? "Admin" : "Field Tech"),
      recipient,
      content,
      type: clientMode ? 'sms' : (isPriority ? 'priority' : (selectedFile ? (selectedFile.fileType.startsWith("image/") ? "image" : "file") : 'chat')),
      fileData: selectedFile?.fileData,
      fileName: selectedFile?.fileName,
      timestamp: new Date().toISOString(),
      status: 'sending',
      is_priority: isPriority,
      meta: clientMode ? { phone, sms_routing: true } : {}
    };
    
    setMessages(prev => [...prev, optimisticMsg]);
    setNewMessage("");
    setSelectedFile(null);
    setIsPriority(false); // Reset priority after sending
    const textarea = document.querySelector('.hub-textarea');
    if (textarea) textarea.style.height = 'auto';
    
    // Replace optimistic message with server data
    const sent = await StitchService.sendMessage(
      optimisticMsg.sender,
      optimisticMsg.content,
      recipient,
      optimisticMsg.type,
      selectedFile?.fileData,
      selectedFile?.fileName,
      { is_priority: optimisticMsg.is_priority, ...optimisticMsg.meta } // Correctly pass priority flag + phone meta
    );

    if (sent) {
       setMessages(prev => prev.map(m => m.id === optimisticMsg.id ? sent : m));
       // Also update cache immediately
       setMessagesCache(cache => ({ ...cache, [recipient]: (cache[recipient] || []).map(m => m.id === optimisticMsg.id ? sent : m) }));
    } else {
       // Revert optimistic if it failed
       console.error("Transmission failed. Reverting local state.");
       setMessages(prev => prev.filter(m => m.id !== optimisticMsg.id));
    }
  };

  const handleSelectContact = (contact) => {
    setSelectedContact(contact);
    
    // INSTANT CACHE LOAD TO PREVENT FLASHING/SLOW DOWN
    const contactKey = contact?.isChannel ? contact.id : contact?.name;
    if (messagesCache[contactKey]) {
      setMessages(messagesCache[contactKey]);
    } else {
      setMessages([]); // clear immediately so old chat doesn't linger
    }
    
    setUnreadCounts((prev) => ({ ...prev, [contactKey]: 0 }));
  };

  const handleFileUpload = (e) => {
    const file = e.target.files[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onloadend = () => {
      setSelectedFile({
        fileData: reader.result,
        fileName: file.name,
        fileType: file.type
      });
    };
    reader.readAsDataURL(file);
    e.target.value = ''; // clear input
  };

  const getSenderAvatar = (senderName) => {
    // Check fleet members for avatar
    const member = fleet.find((f) => f.name === senderName);
    if (member?.avatar) return member.avatar;

    // Check if it's the current user
    if (senderName === user?.name && user?.profilePicture)
      return user.profilePicture;
    if (senderName === "Admin") {
      const adminRoleUser = fleet.find((f) => f.role === "admin" && f.avatar);
      if (adminRoleUser?.avatar) return adminRoleUser.avatar;
    }

    return null;
  };

  const handleQuickReply = async (text) => {
    if (!selectedContact) return;
    const recipient = selectedContact.isChannel ? selectedContact.id : selectedContact.name;

    await StitchService.sendMessage(
      user?.name || (isAdmin ? "Admin" : "Field Tech"),
      text,
      recipient,
    );
  };

  const clearChat = async () => {
    const targetName = selectedContact?.isChannel ? selectedContact.id : selectedContact?.name;
    await StitchService.clearMessages(user?.role, user?.name, targetName);
    setMessages([]);
  };

  const quickReplies = isAdmin
    ? [
        "ETA on arrival?",
        "Job approved.",
        "Send more photos.",
        "Please call office.",
      ]
    : [
        "Arrived at site.",
        "Job complete.",
        "Running 15 mins late.",
        "Need more material.",
      ];

  const createGroupChat = async (e) => {
    e.preventDefault();
    if (!newChannelName.trim()) return;
    const members = [user?.name, ...newGroupMembers];
    const newChan = await StitchService.createChannel(newChannelName, members, user?.name);
    if (newChan) {
      setChannels([...channels, newChan]);
      setNewChannelName("");
      setNewGroupMembers([]);
      setNewGroupMemberSearch("");
      setShowChannelModal(false);
      setSelectedContact({ ...newChan, isChannel: true });
    }
  };

  const deleteGroupChat = async (id, e) => {
    e.stopPropagation();
    await StitchService.deleteChannel(id);
    setChannels(channels.filter(c => c.id !== id));
    if (selectedContact?.id === id) {
      setSelectedContact(null);
    }
  };

  const handleAddUserToGroup = async (channelId, userObj) => {
    const trimmedName = userObj.name.trim();
    const updatedChan = await StitchService.addChannelMember(channelId, trimmedName);
    if (updatedChan) {
      setChannels(channels.map(c => c.id === channelId ? updatedChan : c));
      if (selectedContact?.id === channelId) {
        setSelectedContact({ ...updatedChan, isChannel: true });
      }
      setAddingUserNotif(`${userObj.name} added to ${updatedChan.name}`);
      setTimeout(() => setAddingUserNotif(null), 3000);
    }
  };

  const handleRemoveUserFromGroup = async (channelId, userName) => {
    const updatedChan = await StitchService.removeChannelMember(channelId, userName);
    if (updatedChan) {
      setChannels(channels.map(c => c.id === channelId ? updatedChan : c));
      if (selectedContact?.id === channelId) {
        setSelectedContact({ ...updatedChan, isChannel: true });
      }
      setAddingUserNotif(`${userName} removed from ${updatedChan.name}`);
      setTimeout(() => setAddingUserNotif(null), 3000);
    }
  };

  const handleGroupImageUpload = async (e) => {
    const file = e.target.files[0];
    if (!file || !selectedContact?.isChannel) return;

    const reader = new FileReader();
    reader.onloadend = async () => {
      const img = new Image();
      img.src = reader.result;
      img.onload = async () => {
        const canvas = document.createElement('canvas');
        const MAX_WIDTH = 400;
        const MAX_HEIGHT = 400;
        let width = img.width;
        let height = img.height;

        if (width > height) {
          if (width > MAX_WIDTH) {
            height *= MAX_WIDTH / width;
            width = MAX_WIDTH;
          }
        } else {
          if (height > MAX_HEIGHT) {
            width *= MAX_HEIGHT / height;
            height = MAX_HEIGHT;
          }
        }
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, width, height);
        const compressedData = canvas.toDataURL('image/jpeg', 0.7);

        try {
          const updatedAvatarData = await StitchService.updateChannelAvatar(selectedContact.id, compressedData);
          if (updatedAvatarData) {
            setChannels(prev => prev.map(c => c.id === updatedAvatarData.id ? { ...c, avatar: updatedAvatarData.avatar } : c));
            setSelectedContact(prev => ({ ...prev, avatar: updatedAvatarData.avatar }));
            setAddingUserNotif("Group profile updated.");
            setTimeout(() => setAddingUserNotif(null), 3000);
          } else {
            console.error("Profile update returned no data. Check database permissions/schema.");
          }
        } catch (err) {
          console.error("Supabase avatar update error:", err);
          alert("Failed to update group image. Check database connectivity.");
        }
      };
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const filteredFleet = fleet.filter(
    (member) =>
      member.name !== user?.name &&
      member.role !== 'admin' &&
      (member.name || '').toLowerCase() !== 'admin' &&
      ((member.name || '').toLowerCase().includes(fleetSearch.toLowerCase()) ||
        (member.status || '').toLowerCase().includes(fleetSearch.toLowerCase()))
  );

  const handleReaction = async (messageId, emoji) => {
    // Standardize to the existing reaction handler
    await handleToggleReaction(messageId, emoji);
  };

  const groupedMessages = useMemo(() => {
    const groups = [];
    let lastDate = null;

    const filtered = messages.filter(m => {
      const matchesSearch = chatSearchQuery ? m.content?.toLowerCase().includes(chatSearchQuery.toLowerCase()) : true;
      const matchesPinned = showPinnedOnly ? m.is_pinned : true;
      return matchesSearch && matchesPinned;
    });

    filtered.forEach((msg) => {
      const date = new Date(msg.timestamp).toLocaleDateString([], {
        month: "short",
        day: "numeric",
        year: "numeric",
      });
      const today = new Date().toLocaleDateString([], {
        month: "short",
        day: "numeric",
        year: "numeric",
      });
      const displayDate = date === today ? "Today" : date;

      if (displayDate !== lastDate) {
        groups.push({ type: "date", value: displayDate, id: `date-${msg.id}` });
        lastDate = displayDate;
      }
      groups.push({ type: "message", ...msg });
    });
    return groups;
  }, [messages, chatSearchQuery, showPinnedOnly]);

  return (
    <div className="messages-container fade-in">
      <div
        className={`messages-layout ${selectedContact ? "chat-active" : ""} ${clientMode ? "client-mode-layout" : ""}`}
      >
        {!clientMode && (
          <section className="notifications-column">
          <div className="column-header">
            <h3>Fleet Vitals</h3>
            <span className="badge">{fleet.length}</span>
          </div>

          <div className="fleet-search-wrap">
            <span className="search-icon-mini" style={{ display: 'flex', alignItems: 'center' }}>
              <AnimatedSearch size={16} color="var(--hub-text-secondary)" />
            </span>
            <input
              type="text"
              placeholder="Search fleet..."
              value={fleetSearch}
              onChange={(e) => setFleetSearch(e.target.value)}
              className="fleet-search-input"
            />
          </div>

          <div className="fleet-list">
            {/* Custom Group Channels — only show channels this user is a member of or that are public */}
            {channels
              .filter(chan => {
                if (chan.isPublic) return true;
                if (!user?.name || !chan.members) return false;
                
                const myName = user.name.trim().toLowerCase();
                const myEmail = user.email ? user.email.trim().toLowerCase() : null;
                
                // Matches if their name is in the list (case-insensitive) 
                // OR if their email matches a name in the list (if admin typed email instead)
                return chan.members.some(m => {
                  const memberStr = m.trim().toLowerCase();
                  return memberStr === myName || (myEmail && memberStr === myEmail);
                });
              })
              .map((chan) => (
              <div
                key={chan.id}
                className={`fleet-item group-channel-item ${selectedContact?.id === chan.id ? "active" : ""}`}
                onClick={() => handleSelectContact({ ...chan, isChannel: true })}
              >
                <div className="fleet-avatar-wrap">
                  <div 
                    className={`fleet-avatar ${isAdmin ? 'admin-touch' : ''}`} 
                    style={{ cursor: isAdmin ? 'pointer' : 'default' }}
                    onClick={(e) => {
                      if (isAdmin) {
                        e.stopPropagation();
                        handleSelectContact({ ...chan, isChannel: true });
                        setTimeout(() => groupImageInputRef.current?.click(), 100);
                      }
                    }}
                    title={isAdmin ? "Click to change group image" : ""}
                  >
                    {chan.avatar ? (
                      <img src={chan.avatar} style={{ width: '100%', height: '100%', objectFit: 'cover' }} alt="" />
                    ) : (
                      <span className="material-symbols-outlined" style={{fontSize: '18px', color: 'white'}}>groups</span>
                    )}
                  </div>
                </div>
                <div className="fleet-info" style={{ flex: 1, minWidth: 0, width: '100%' }}>
                  <div className="fleet-name-row" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", width: '100%' }}>
                    <span className="fleet-name" style={{ flex: 1 }}>{chan.name}</span>
                    {unreadCounts[chan.id] > 0 && selectedContact?.id !== chan.id && (
                       <span style={{ background: '#ef4444', color: 'white', borderRadius: '12px', padding: '2px 6px', fontSize: '0.65rem', fontWeight: 900, marginRight: '8px' }}>
                         {unreadCounts[chan.id]}
                       </span>
                    )}
                    <button 
                      className="sidebar-more-btn"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleSelectContact({ ...chan, isChannel: true });
                        setShowSettingsMenu(true);
                      }}
                      style={{ background: 'none', border: 'none', color: 'var(--hub-text-secondary)', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '4px', borderRadius: '4px' }}
                    >
                      <span className="material-symbols-outlined" style={{ fontSize: '18px' }}>more_vert</span>
                    </button>
                  </div>
                  <div className="status-wrap">
                    <span className="fleet-status">Group Chat</span>
                  </div>
                </div>
              </div>
            ))}
            
            {isAdmin && (
              <button className="create-group-btn" onClick={() => setShowChannelModal(true)} style={{ width: '100%', padding: '10px', background: 'transparent', border: '1px dashed #444', color: 'var(--hub-text-secondary)', borderRadius: '8px', cursor: 'pointer', marginTop: '10px', display: 'flex', justifyContent: 'center', alignItems: 'center', gap: '8px', fontWeight: 'bold' }}>
                 <span className="material-symbols-outlined" style={{fontSize: '16px'}}>add</span>
                 New Group Chat
              </button>
            )}
            <hr style={{ border: 'none', borderTop: '1px solid #2a2a2a', margin: '20px 0' }}/>

            {filteredFleet.map((member) => (
              <div
                key={member.name}
                className={`fleet-item ${selectedContact?.name === member.name ? "active" : ""}`}
                onClick={() => handleSelectContact(member)}
              >
                <div className="fleet-avatar-wrap">
                  <div className="fleet-avatar">
                    {(member.avatar || member.picture || member.profileImage) ? (
                      <img
                        src={member.avatar || member.picture || member.profileImage}
                        style={{
                          width: "100%",
                          height: "100%",
                          borderRadius: "12px",
                          objectFit: "cover",
                        }}
                        alt=""
                      />
                    ) : (
                      member.name[0]
                    )}
                  </div>
                  {onlineUsers.includes(member.name) && (
                    <span className="online-pulse-indicator" title="Online"></span>
                  )}
                </div>
                <div className="fleet-info">
                  <div
                    className="fleet-name-row"
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      gap: "12px",
                    }}
                  >
                    <span
                      className="fleet-name"
                      style={{ flex: 1, marginRight: "8px" }}
                    >
                      {member.name}
                    </span>
                    {unreadCounts[member.name] > 0 && selectedContact?.name !== member.name && (
                       <span style={{ background: '#ef4444', color: 'white', borderRadius: '12px', padding: '2px 6px', fontSize: '0.65rem', fontWeight: 900, marginRight: '8px' }}>
                         {unreadCounts[member.name]}
                       </span>
                    )}

                  </div>
                  <div className="status-wrap">
                    <span className="fleet-status">
                      {onlineUsers.includes(member.name) ? 'Online' : 'Offline'}
                    </span>
                  </div>
                </div>
              </div>
            ))}
            {filteredFleet.length === 0 && (
              <div className="empty-search">No matching units found</div>
            )}
          </div>

          <div className="column-header" style={{ marginTop: "32px" }}>
            <h3>April Intelligence</h3>
            <span className="badge">{notifications.length}</span>
          </div>
          <div className="notifications-list">
            {notifications.map((notif) => (
              <div
                key={notif.id}
                className={`notif-card ${notif.type} fade-in`}
                onClick={() =>
                  notif.type === "job_report" && setSelectedReport(notif)
                }
              >
                <div className="notif-header">
                  <div className="notif-icon">
                    {notif.type === "job_report"
                      ? "📋"
                      : notif.type === "inventory"
                        ? "📦"
                        : notif.type === "late_alert"
                          ? "🚨"
                          : "🔔"}
                  </div>
                  <div className="notif-content-wrap">
                    <span className="notif-title">{notif.title}</span>
                    <p className="notif-preview-text">{notif.content}</p>
                    <div className="notif-meta">
                      <span className="notif-time">
                        {new Date(notif.timestamp).toLocaleTimeString([], {
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                      </span>
                      {notif.type === "job_report" && (
                        <span
                          style={{
                            color: "var(--hub-primary)",
                            fontSize: "0.6rem",
                            fontWeight: 900,
                          }}
                        >
                          VIEW REPORT
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </section>
        )}

        <section className={`chat-column ${clientMode ? "client-mode-chat" : ""}`}>
          {selectedContact && (
          <header className="chat-header">
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                width: "100%",
              }}
            >
              <div
                style={{ display: "flex", alignItems: "center", gap: "8px" }}
              >
                {/* Mobile back button — hidden on desktop via CSS */}
                {!clientMode && (
                  <button
                    className="mobile-chat-back"
                    onClick={() => setSelectedContact(null)}
                  style={{
                    background: "none",
                    border: "none",
                    color: "var(--hub-primary)",
                    cursor: "pointer",
                    display: "flex",
                    alignItems: "center",
                    padding: "4px",
                    borderRadius: "6px",
                  }}
                >
                  <span
                    className="material-symbols-outlined"
                    style={{ fontSize: "22px" }}
                  >
                    arrow_back
                  </span>
                </button>
                )}
                <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                  {selectedContact.isChannel && (
                    <div 
                      onClick={() => { if(isAdmin) groupImageInputRef.current?.click(); }}
                      style={{ cursor: isAdmin ? 'pointer' : 'default', width: '32px', height: '32px', borderRadius: '8px', overflow: 'hidden', background: '#333', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
                    >
                      {selectedContact.avatar ? (
                        <img src={selectedContact.avatar} style={{ width: '100%', height: '100%', objectFit: 'cover' }} alt="" />
                      ) : (
                        <span className="material-symbols-outlined" style={{ fontSize: '18px', color: 'white' }}>groups</span>
                      )}
                    </div>
                  )}
                  <h2 style={{ fontSize: "1.1rem", margin: 0 }}>
                    {selectedContact.name}
                  </h2>
                </div>
              </div>

              <div className="chat-header-search" style={{ flex: 1, maxWidth: '400px' }}>
                <span className="material-symbols-outlined search-icon" style={{ zIndex: 2 }}>search</span>
                <input 
                  type="text" 
                  placeholder="Search transmissions..." 
                  value={chatSearchQuery}
                  onChange={(e) => setChatSearchQuery(e.target.value)}
                  style={{ position: 'relative', zIndex: 2, color: 'white', background: 'transparent' }}
                />
                {chatSearchQuery && (
                  <button className="clear-search" onClick={() => setChatSearchQuery("")} style={{ zIndex: 2 }}>
                    <span className="material-symbols-outlined">close</span>
                  </button>
                )}
              </div>

              <div className="chat-actions" style={{ position: 'relative', display: 'flex', gap: '8px' }}>
                    <button 
                      className={`icon-btn ${showPinnedOnly ? 'active' : ''}`}
                      title="Pinned Transmissions"
                      onClick={() => setShowPinnedOnly(!showPinnedOnly)}
                      style={{ color: showPinnedOnly ? 'var(--hub-primary)' : 'inherit' }}
                    >
                      <span className="material-symbols-outlined">push_pin</span>
                    </button>
                    {!clientMode && (
                    <button 
                      className="icon-btn" 
                      title="April Intelligence Summary" 
                      onClick={handleGenerateSummary}
                      disabled={isSummarizing}
                    >
                      <span className="material-symbols-outlined" style={{ animation: isSummarizing ? 'spin 2s linear infinite' : 'none' }}>
                        {isSummarizing ? 'sync' : 'psychology'}
                      </span>
                    </button>
                    )}
                    {!clientMode && (
                    <button 
                      className="icon-btn" 
                      title="Settings" 
                      onClick={(e) => { e.stopPropagation(); setShowSettingsMenu(!showSettingsMenu); }} 
                      style={{ display: 'flex', border: 'none', background: 'none', color: 'var(--hub-primary)', cursor: 'pointer' }}
                    >
                      <span className="material-symbols-outlined" style={{ fontSize: '24px' }}>more_vert</span>
                    </button>
                    )}
                {showSettingsMenu && (
                  <>
                    <div 
                      style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, zIndex: 99 }} 
                      onClick={() => setShowSettingsMenu(false)}
                    />
                    <div style={{ position: 'absolute', top: '100%', right: 0, background: '#1e293b', border: '1px solid #334155', borderRadius: '8px', zIndex: 100, minWidth: '160px', overflow: 'hidden', boxShadow: '0 4px 12px rgba(0,0,0,0.5)' }}>
                      {selectedContact?.isChannel && (isAdmin || selectedContact.createdBy === user?.name) && (
                        <button 
                          onClick={() => { setShowAddMemberModal(true); setShowSettingsMenu(false); }} 
                          style={{ width: '100%', textAlign: 'left', padding: '12px 16px', background: 'none', border: 'none', borderBottom: '1px solid #334155', color: 'white', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '8px' }}
                        >
                          <span className="material-symbols-outlined" style={{ fontSize: '18px' }}>person_add</span>
                          Add Members
                        </button>
                      )}
                      
                      {selectedContact?.isChannel && (isAdmin || selectedContact.createdBy === user?.name) && (
                        <button 
                          onClick={(e) => { deleteGroupChat(selectedContact.id, e); setShowSettingsMenu(false); }} 
                          style={{ width: '100%', textAlign: 'left', padding: '12px 16px', background: 'none', border: 'none', borderBottom: '1px solid #334155', color: '#ef4444', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '8px' }}
                        >
                          <span className="material-symbols-outlined" style={{ fontSize: '18px' }}>delete_forever</span>
                          Delete Group
                        </button>
                      )}
                      
                      <button 
                        onClick={(e) => { clearChat(); setShowSettingsMenu(false); }} 
                        style={{ width: '100%', textAlign: 'left', padding: '12px 16px', background: 'none', border: 'none', color: '#f59e0b', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '8px' }}
                      >
                        <span className="material-symbols-outlined" style={{ fontSize: '18px' }}>clear_all</span>
                        Clear Chat Log
                      </button>
                    </div>
                  </>
                )}
              </div>
            </div>
            
            {/* Success Toast */}
            {addingUserNotif && (
              <div style={{ position: 'absolute', top: '10px', left: '50%', transform: 'translateX(-50%)', background: 'var(--hub-primary)', color: 'black', padding: '8px 16px', borderRadius: '20px', fontWeight: 'bold', fontSize: '0.8rem', zIndex: 10 }}>
                {addingUserNotif}
              </div>
            )}
            
          </header>
          )}

          {aiSummary && !aiSummary.empty && (
            <div className="ai-summary-overlay fade-in">
              <div className="ai-summary-title">
                <span className="material-symbols-outlined">psychology</span>
                April Intel Brief
                <button onClick={() => setAiSummary(null)} style={{ marginLeft: 'auto', background: 'none', border: 'none', color: '#64748b', cursor: 'pointer', fontSize: '1.1rem', lineHeight: 1 }}>✕</button>
              </div>

              <div className="ai-brief-grid">
                <div className="ai-brief-card">
                  <div className="ai-brief-card-label">👥 Active Members</div>
                  <div className="ai-brief-card-value">{aiSummary.members?.join(', ')}</div>
                </div>
                <div className="ai-brief-card">
                  <div className="ai-brief-card-label">💬 Transmissions</div>
                  <div className="ai-brief-card-value">{aiSummary.count}</div>
                </div>
              </div>

              {(aiSummary.dates || aiSummary.times) && (
                <div className="ai-brief-section">
                  <div className="ai-brief-section-title">📅 Schedule Detected</div>
                  {aiSummary.dates && <div className="ai-brief-tag-row">{aiSummary.dates.map(d => <span key={d} className="ai-brief-tag date-tag">{d}</span>)}</div>}
                  {aiSummary.times && <div className="ai-brief-tag-row">{aiSummary.times.map(t => <span key={t} className="ai-brief-tag time-tag">{t}</span>)}</div>}
                </div>
              )}

              {(aiSummary.hasJobs || aiSummary.hasActions) && (
                <div className="ai-brief-section">
                  <div className="ai-brief-section-title">⚡ Flags</div>
                  {aiSummary.hasJobs && <div className="ai-brief-flag">🔧 Job / Work activity detected</div>}
                  {aiSummary.hasActions && <div className="ai-brief-flag">📌 Action items flagged — check recent messages</div>}
                </div>
              )}

              <div className="ai-brief-section">
                <div className="ai-brief-section-title">🗨️ Recent Context</div>
                {aiSummary.recentMsgs?.map((m, i) => (
                  <div key={i} className="ai-brief-recent-msg">
                    <span className="ai-brief-sender">{m.sender}</span>
                    <span className="ai-brief-content">"{m.content}"</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div
            className="chat-window-scroll-container"
            ref={scrollContainerRef}
          >
            {!selectedContact ? (
              <div style={{ height: '100%', display: 'flex', justifyContent: 'center', alignItems: 'center', color: 'var(--hub-text-secondary)', flexDirection: 'column', gap: '16px' }}>
                <AnimatedRadar size={48} color="var(--hub-primary)" />
                <p>Select a contact or create a group to begin transmission.</p>
              </div>
            ) : (
              <div className="messages-list">
                {groupedMessages
                  .filter(m => !showPinnedOnly || m.is_pinned || m.type === 'date')
                  .map((item) => {
                  if (item.type === "date") {
                    return (
                      <div key={item.id} className="date-separator">
                        <span>{item.value}</span>
                      </div>
                    );
                  }

                const isMe =
                  item.sender === (user?.name || (isAdmin ? "Admin" : "Field Tech")) ||
                  (isAdmin && item.sender === "Admin");
                const senderAvatar = getSenderAvatar(item.sender);

                return (
                  <div key={item.id} className={`tactical-message-line fade-in ${item.type === 'priority' ? 'priority-broadcast' : ''}`}>
                    {!clientMode && (
                    <div className="unit-badge">
                      {senderAvatar ? (
                        <img src={senderAvatar} alt="" />
                      ) : (
                        <div className="badge-placeholder">
                          {item.sender[0]}
                        </div>
                      )}
                    </div>
                    )}

                    <div className="message-body" style={{ display: 'flex', flexDirection: 'column', flex: 1, minWidth: 0 }}>
                      <div style={{ display: 'flex', alignItems: 'center' }}>
                        <span className="unit-callsign">{item.sender}</span>
                        <span className="colon-separator" style={{ margin: '0 8px 0 2px' }}>:</span>
                        <span className="transmission-time" style={{ fontSize: '0.65rem', color: 'var(--hub-text-dim)', opacity: 0.6 }}>
                          {new Date(item.timestamp).toLocaleTimeString([], {
                            hour: "2-digit",
                            minute: "2-digit",
                          })}
                        </span>
                        {isMe && item.status === "read" && (
                          <span className="material-symbols-outlined read-indicator" style={{ fontSize: '0.9rem', color: 'var(--hub-primary)', opacity: 0.6, marginLeft: '4px' }}>
                            done_all
                          </span>
                        )}
                      </div>

                      <div className="transmission-content" style={{ display: 'flex', flexDirection: 'column', gap: '16px', width: '100%', marginTop: '4px' }}>
                        <div style={{ display: 'flex', flexWrap: 'nowrap', gap: '16px', justifyContent: 'flex-start', alignItems: 'flex-start', width: '100%' }}>
                          <div style={{ flex: '0 1 auto', minWidth: 0, overflowWrap: 'anywhere' }}>
                            {item.content && item.content !== '[Attached Image]' && item.content !== '[Attached File]' && (
                              <span className="text-payload">{item.content}</span>
                            )}
                            
                            {item.type === "file" && item.fileData && (
                              <div className="file-stream-attachment" style={{ marginTop: '12px', display: 'inline-flex', background: 'rgba(255,255,255,0.08)', border: '1px solid rgba(255,255,255,0.1)', padding: '8px 12px', borderRadius: '8px' }}>
                                <span className="material-symbols-outlined" style={{ marginRight: '8px', color: 'var(--hub-primary)' }}>
                                  description
                                </span>
                                <a href={item.fileData} download={item.fileName} style={{ color: 'white', textDecoration: 'none', fontWeight: 600 }}>
                                  {item.fileName || 'Attachment'}
                                </a>
                              </div>
                            )}
                          </div>

                          {item.type === "image" && item.fileData && (
                            <div className="image-stream-attachment" style={{ position: 'relative', flexShrink: 0, zIndex: 10, alignSelf: 'flex-start' }}>
                              <img src={item.fileData} alt="Shared" onClick={() => setViewingPhoto(item.fileData)} onLoad={() => { if (messagesEndRef.current) messagesEndRef.current.scrollIntoView({ behavior: 'smooth' }); }} style={{ cursor: 'pointer', maxWidth: '180px', maxHeight: '180px', objectFit: 'cover', borderRadius: '12px', border: '1px solid rgba(255,255,255,0.1)' }} />
                              <a href={item.fileData} download={item.fileName || 'image.png'} className="photo-download-btn" style={{ position: 'absolute', top: '8px', right: '8px', background: 'rgba(0,0,0,0.6)', color: 'white', border: '1px solid rgba(255,255,255,0.2)', borderRadius: '50%', width: '32px', height: '32px', display: 'flex', alignItems: 'center', justifyContent: 'center', textDecoration: 'none', zIndex: 1, transition: 'background 0.2s' }}>
                                 <span className="material-symbols-outlined" style={{ fontSize: '18px' }}>download</span>
                              </a>
                            </div>
                          )}

                          {item.type === "audio/webm" && item.fileData && (
                            <div className="voice-note-player">
                              <span className="material-symbols-outlined" style={{ color: 'var(--hub-primary)' }}>mic</span>
                              <audio src={item.fileData} controls style={{ height: '32px' }} />
                            </div>
                          )}
                          
                          <div style={{ display: 'flex', alignItems: 'center', gap: '2px', flexShrink: 0 }}>
                            <span 
                              className={`material-symbols-outlined pin-indicator ${item.is_pinned ? 'pinned' : ''}`} 
                              style={{ opacity: item.is_pinned ? 1 : 0.4 }}
                              onClick={(e) => handleTogglePin(e, item.id, item.is_pinned)}
                              title={item.is_pinned ? "Unpin message" : "Pin message"}
                            >
                              {item.is_pinned ? 'push_pin' : 'keep'}
                            </span>
                            {isMe && !String(item.id).startsWith('optimistic-') && (
                              <span
                                className="material-symbols-outlined"
                                onClick={() => handleDeleteMessage(item.id)}
                                title="Delete my message"
                                style={{ fontSize: '1rem', color: '#ef4444', opacity: 0.4, cursor: 'pointer', padding: '4px', borderRadius: '50%', transition: 'opacity 0.2s' }}
                                onMouseEnter={e => e.currentTarget.style.opacity = 1}
                                onMouseLeave={e => e.currentTarget.style.opacity = 0.4}
                              >
                                delete
                              </span>
                            )}
                          </div>
                          </div>

                        {/* Reaction List */}
                        {item.reactions && Object.keys(item.reactions).length > 0 && (
                          <div className="message-reactions-row">
                            {Object.entries(item.reactions).map(([emoji, users]) => (
                              <button 
                                key={emoji} 
                                className={`reaction-pill ${users.includes(user?.name) ? 'active' : ''}`}
                                onClick={() => handleToggleReaction(item.id, emoji)}
                              >
                                <span className="emoji">{emoji}</span>
                                <span className="count">{users.length}</span>
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
              {Object.keys(typingUsers).filter(u => typingUsers[u]).map(u => (
                <div key={u} className="typing-status-active">
                  <span className="material-symbols-outlined" style={{ fontSize: '16px' }}>edit</span>
                  {u} is drafting a transmission...
                </div>
              ))}
              <div ref={messagesEndRef} />
            </div>
            )}
          </div>

          {selectedContact && (
          <div className="hub-input-wrap">
            {!clientMode && (
            <div className="quick-replies-row">
              {quickReplies.map((reply, idx) => (
                <button
                  key={idx}
                  className="quick-reply-btn"
                  onClick={() => handleQuickReply(reply)}
                >
                  {reply}
                </button>
              ))}
            </div>
            )}
            <form className="input-container" onSubmit={handleSendMessage}>
              <div className="input-field-wrapper">
                <div className="emoji-trigger-wrap" ref={emojiPickerRef}>
                  <span
                    className={`material-symbols-outlined emoji-btn ${showEmojis ? "active" : ""}`}
                    onClick={() => setShowEmojis(!showEmojis)}
                  >
                    mood
                  </span>
                  {showEmojis && (
                    <div className="emoji-picker-bubble">
                      {emojis.map((e) => (
                        <span
                          key={e}
                          className="emoji-item"
                          onClick={() => handleEmojiSelect(e)}
                        >
                          {e}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
                <textarea
                  placeholder={clientMode ? "Message client via SMS..." : "Transmit message to channel..."}
                  value={newMessage}
                  onChange={(e) => {
                    setNewMessage(e.target.value);
                    e.target.style.height = 'auto';
                    e.target.style.height = `${e.target.scrollHeight}px`;
                    broadcastTyping(true);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault();
                      handleSendMessage(e);
                      e.target.style.height = 'auto';
                    }
                  }}
                  rows={1}
                  className="hub-textarea"
                />
                <input
                  type="file"
                  ref={groupImageInputRef}
                  accept="image/*"
                  style={{ display: "none" }}
                  onChange={handleGroupImageUpload}
                />
                <input
                  type="file"
                  ref={fileInputRef}
                  style={{ display: "none" }}
                  onChange={handleFileUpload}
                />
                <span
                  className="material-symbols-outlined attachment-btn"
                  onClick={() => fileInputRef.current.click()}
                  style={{ marginRight: '8px' }}
                >
                  attach_file
                </span>
                <span
                  className={`material-symbols-outlined mic-btn ${isRecording ? 'recording' : ''}`}
                  onMouseDown={startRecording}
                  onMouseUp={stopRecording}
                  onMouseLeave={stopRecording}
                  style={{ cursor: 'pointer', marginRight: selectedFile ? '8px' : '0' }}
                >
                  {isRecording ? 'settings_voice' : 'mic'}
                </span>
                {!clientMode && (
                <span
                  className={`material-symbols-outlined priority-toggle ${isPriority ? 'active' : ''}`}
                  onClick={() => setIsPriority(!isPriority)}
                  title="Toggle Priority Broadcast"
                  style={{ cursor: 'pointer', margin: '0 8px', color: isPriority ? '#ef4444' : 'var(--hub-text-secondary)', transition: 'all 0.2s' }}
                >
                  {isPriority ? 'notification_important' : 'campaign'}
                </span>
                )}
                
                {selectedFile && (
                  <div style={{ position: 'relative', display: 'flex', alignItems: 'center', marginRight: '8px' }}>
                     {selectedFile.fileType.startsWith('image/') ? (
                       <img src={selectedFile.fileData} style={{ width: '36px', height: '36px', objectFit: 'cover', borderRadius: '4px', border: '1px solid rgba(255,255,255,0.2)' }} alt="Preview" />
                     ) : (
                       <div style={{ width: '36px', height: '36px', background: 'rgba(255,255,255,0.1)', borderRadius: '4px', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                         <span className="material-symbols-outlined" style={{ fontSize: '18px' }}>description</span>
                       </div>
                     )}
                     <button onClick={(e) => { e.preventDefault(); setSelectedFile(null); }} style={{ position: 'absolute', top: '-6px', right: '-6px', background: 'var(--hub-urgent)', color: 'white', borderRadius: '50%', width: '16px', height: '16px', fontSize: '10px', border: 'none', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 0, zIndex: 10 }}>×</button>
                  </div>
                )}
              </div>
              <button type="submit" className="send-btn">
                <span className="send-text" style={{ fontSize: '0.85rem', fontWeight: 800 }}>SEND</span>
                <AnimatedSend size={16} color="black" />
              </button>
            </form>
          </div>
          )}
        </section>
      </div>

      {selectedReport && (
        <div
          className="report-modal-overlay"
          onClick={() => setSelectedReport(null)}
        >
          <div
            className="report-modal-content"
            onClick={(e) => e.stopPropagation()}
          >
            <header className="report-header">
              <h2>Mission: {selectedReport.metadata.customer}</h2>
              <button
                className="close-btn"
                onClick={() => setSelectedReport(null)}
              >
                ×
              </button>
            </header>
            <div className="report-grid">
              <div className="report-details">
                <div className="detail-item">
                  <label>Service Technician</label>
                  <span>{selectedReport.metadata.tech}</span>
                </div>
                <div className="detail-item">
                  <label>Transmission Time</label>
                  <span>
                    {new Date(selectedReport.timestamp).toLocaleString()}
                  </span>
                </div>
                <div className="detail-item full-width">
                  <label>Intelligence / Field Notes</label>
                  <p>{selectedReport.metadata.notes || "No notes provided."}</p>
                </div>
                <div
                  style={{ display: "flex", gap: "16px", marginTop: "auto" }}
                >
                  <button
                    className="btn btn-primary"
                    style={{
                      flex: 1,
                      height: "60px",
                      borderRadius: "16px",
                      background: "var(--hub-primary)",
                      color: "black",
                      fontWeight: 900,
                    }}
                  >
                    APPROVE MISSION
                  </button>
                  <button
                    className="btn btn-secondary"
                    style={{ flex: 1, height: "60px", borderRadius: "16px" }}
                  >
                    REVISION REQUIRED
                  </button>
                </div>
              </div>
              <div className="report-media">
                <label>Visual Confirmation</label>
                <div className="photo-container">
                  {selectedReport.metadata.photo ? (
                    <img src={selectedReport.metadata.photo} alt="Job site" />
                  ) : (
                    <div className="no-photo">NO VISUAL DATA</div>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
      {showChannelModal && (
        <div className="report-modal-overlay" onClick={() => setShowChannelModal(false)}>
          <div className="report-modal-content" style={{ maxWidth: '460px', width: '90%', background: '#0f172a', border: '1px solid #334155', borderRadius: '16px', overflow: 'hidden' }} onClick={e => e.stopPropagation()}>
            <header className="report-header" style={{ padding: '20px 24px', borderBottom: '1px solid #334155', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div>
                <h2 style={{ margin: 0, fontSize: '1.1rem', fontWeight: 800, color: 'white' }}>New Group Channel</h2>
                <p style={{ margin: '4px 0 0', fontSize: '0.75rem', color: '#64748b' }}>Only added members will see this channel</p>
              </div>
              <button className="close-btn" style={{ background: 'none', border: 'none', color: '#64748b', fontSize: '1.5rem', cursor: 'pointer' }} onClick={() => setShowChannelModal(false)}>×</button>
            </header>
            <form onSubmit={createGroupChat} style={{ display: 'flex', flexDirection: 'column', gap: '0' }}>
              <div style={{ padding: '20px 24px', borderBottom: '1px solid #1e293b' }}>
                <label style={{ display: 'block', marginBottom: '8px', fontSize: '0.75rem', fontWeight: 700, color: '#94a3b8', textTransform: 'uppercase', letterSpacing: '0.08em' }}>Channel Name</label>
                <input
                  type="text"
                  value={newChannelName}
                  onChange={e => setNewChannelName(e.target.value)}
                  style={{ width: '100%', padding: '12px 14px', background: '#1e293b', border: '1px solid #334155', color: 'white', borderRadius: '10px', fontSize: '0.95rem', boxSizing: 'border-box' }}
                  placeholder="e.g. Area 5 Team, Orlando Crew..."
                  autoFocus
                  required
                />
              </div>

              {/* Member Search */}
              <div style={{ padding: '20px 24px', borderBottom: '1px solid #1e293b' }}>
                <label style={{ display: 'block', marginBottom: '8px', fontSize: '0.75rem', fontWeight: 700, color: '#94a3b8', textTransform: 'uppercase', letterSpacing: '0.08em' }}>Add Members</label>
                <input
                  type="text"
                  value={newGroupMemberSearch || ''}
                  onChange={e => setNewGroupMemberSearch(e.target.value)}
                  style={{ width: '100%', padding: '10px 14px', background: '#1e293b', border: '1px solid #334155', color: 'white', borderRadius: '10px', fontSize: '0.85rem', boxSizing: 'border-box', marginBottom: '10px' }}
                  placeholder="Search by name or email..."
                />
                {/* Fleet list filtered by search */}
                <div style={{ maxHeight: '160px', overflowY: 'auto', borderRadius: '8px', border: '1px solid #1e293b' }}>
                  {fleet
                    .filter(m => m.name !== user?.name && (
                      !newGroupMemberSearch || 
                      m.name.toLowerCase().includes((newGroupMemberSearch||'').toLowerCase()) ||
                      (m.email||'').toLowerCase().includes((newGroupMemberSearch||'').toLowerCase())
                    ))
                    .map(m => {
                      const alreadyAdded = newGroupMembers.includes(m.name);
                      return (
                        <div key={m.name} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '10px 14px', borderBottom: '1px solid #1e293b', background: alreadyAdded ? 'rgba(173,255,47,0.05)' : 'transparent' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                            {m.avatar ? (
                              <img src={m.avatar} style={{ width: '28px', height: '28px', borderRadius: '50%', objectFit: 'cover' }} alt="" />
                            ) : (
                              <div style={{ width: '28px', height: '28px', borderRadius: '50%', background: '#334155', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 800, fontSize: '0.75rem', color: 'var(--hub-primary)' }}>{m.name[0]}</div>
                            )}
                            <div>
                              <div style={{ fontWeight: 700, fontSize: '0.85rem', color: 'white' }}>{m.name}</div>
                              {m.email && <div style={{ fontSize: '0.7rem', color: '#64748b' }}>{m.email}</div>}
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              if (alreadyAdded) {
                                setNewGroupMembers(prev => prev.filter(n => n !== m.name));
                              } else {
                                setNewGroupMembers(prev => [...prev, m.name]);
                              }
                            }}
                            style={{ padding: '4px 12px', borderRadius: '6px', fontSize: '0.75rem', fontWeight: 700, cursor: 'pointer', border: 'none', background: alreadyAdded ? 'rgba(239,68,68,0.15)' : 'rgba(173,255,47,0.15)', color: alreadyAdded ? '#ef4444' : 'var(--hub-primary)' }}
                          >
                            {alreadyAdded ? 'Remove' : 'Add'}
                          </button>
                        </div>
                      );
                    })}
                  {fleet.filter(m => m.name !== user?.name).length === 0 && (
                    <div style={{ padding: '16px', textAlign: 'center', color: '#64748b', fontSize: '0.8rem' }}>No field techs found in fleet yet.</div>
                  )}
                </div>

                {/* Added members chips */}
                {newGroupMembers.length > 0 && (
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', marginTop: '10px' }}>
                    {newGroupMembers.map(name => (
                      <span key={name} style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', background: 'rgba(173,255,47,0.1)', border: '1px solid rgba(173,255,47,0.3)', color: 'var(--hub-primary)', padding: '4px 10px', borderRadius: '100px', fontSize: '0.75rem', fontWeight: 700 }}>
                        {name}
                        <span onClick={() => setNewGroupMembers(prev => prev.filter(n => n !== name))} style={{ cursor: 'pointer', opacity: 0.7 }}>×</span>
                      </span>
                    ))}
                  </div>
                )}
              </div>

              <div style={{ padding: '16px 24px' }}>
                <button type="submit" disabled={!newChannelName.trim()} style={{ width: '100%', padding: '13px', background: newChannelName.trim() ? 'var(--hub-primary)' : '#334155', color: newChannelName.trim() ? 'black' : '#64748b', fontWeight: 800, border: 'none', borderRadius: '10px', cursor: newChannelName.trim() ? 'pointer' : 'not-allowed', fontSize: '0.9rem', letterSpacing: '0.03em' }}>
                  🚀 Deploy Channel {newGroupMembers.length > 0 ? `(${newGroupMembers.length + 1} members)` : '(Admin only)'}
                </button>
                {newGroupMembers.length === 0 && (
                  <p style={{ textAlign: 'center', margin: '8px 0 0', fontSize: '0.7rem', color: '#64748b' }}>You can add members after creation via the ⋮ menu</p>
                )}
              </div>
            </form>
          </div>
        </div>
      )}


      {showAddMemberModal && selectedContact?.isChannel && (
        <div className="report-modal-overlay" onClick={() => setShowAddMemberModal(false)} style={{ zIndex: 1000, display: 'flex', alignItems: 'center', justifyContent: 'center', position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, background: 'rgba(0,0,0,0.85)' }}>
          <div className="report-modal-content" style={{ maxWidth: '400px', width: '90%', background: '#1e293b', border: '1px solid #334155', borderRadius: '12px', overflow: 'hidden', display: 'flex', flexDirection: 'column', maxHeight: '80vh' }} onClick={e => e.stopPropagation()}>
            <header className="report-header" style={{ padding: '16px', borderBottom: '1px solid #334155', display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: '#0f172a' }}>
              <h2 style={{ fontSize: '1.2rem', margin: 0, color: 'white' }}>Manage Group</h2>
              <button className="close-btn" style={{ background: 'none', border: 'none', color: '#64748b', fontSize: '1.5rem', cursor: 'pointer' }} onClick={() => setShowAddMemberModal(false)}>×</button>
            </header>
            
            <div style={{ padding: '16px', borderBottom: '1px solid #334155', background: '#1e293b' }}>
              <input 
                type="text" 
                placeholder="Search unit by name to add..." 
                value={memberSearchText}
                onChange={(e) => setMemberSearchText(e.target.value)}
                style={{ width: '100%', padding: '10px 12px', borderRadius: '8px', border: '1px solid #475569', background: '#0f172a', color: 'white' }}
              />
            </div>

            <div style={{ overflowY: 'auto', padding: '0', flex: 1 }}>
              {/* CURRENT MEMBERS */}
              <div style={{ padding: '16px 16px 8px 16px', fontSize: '0.75rem', fontWeight: 'bold', color: '#94a3b8', textTransform: 'uppercase', letterSpacing: '1px' }}>Current Members</div>
              {selectedContact.members.map(memberName => {
                 const mObj = fleet.find(f => f.name === memberName) || { name: memberName };
                 return (
                  <div key={memberName} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '12px 16px', borderBottom: '1px solid #334155' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                      {mObj.avatar ? (
                         <img src={mObj.avatar} style={{width:'32px', height:'32px', borderRadius:'50%', objectFit:'cover'}} alt=""/>
                      ) : (
                         <div style={{width:'32px', height:'32px', borderRadius:'50%', background:'#444', display:'flex', justifyContent:'center', alignItems:'center', fontWeight: 'bold', color:'white'}}>{memberName[0]}</div>
                      )}
                      <span style={{color:'white', fontWeight: 600}}>{memberName} {memberName === selectedContact.createdBy ? <span style={{fontSize:'0.7rem', color:'var(--hub-primary)', marginLeft:'4px'}}>(Owner)</span> : ''}</span>
                    </div>
                    {user?.role === 'admin' && memberName !== user?.name && memberName !== selectedContact.createdBy && (
                      <div style={{ display: 'flex', gap: '8px' }}>
                        <button onClick={() => handleRemoveUserFromGroup(selectedContact.id, memberName)} style={{ background: 'rgba(239, 68, 68, 0.1)', color: '#ef4444', border: '1px solid rgba(239, 68, 68, 0.2)', padding: '6px 10px', borderRadius: '6px', fontSize: '0.7rem', fontWeight: 'bold', cursor: 'pointer' }}>
                          Remove
                        </button>
                        <button onClick={() => { handleRemoveUserFromGroup(selectedContact.id, memberName); setAddingUserNotif(`User ${memberName} blocked from group.`); setTimeout(() => setAddingUserNotif(null), 3000); }} style={{ background: '#ef4444', color: 'white', border: 'none', padding: '6px 10px', borderRadius: '6px', fontSize: '0.7rem', fontWeight: 'bold', cursor: 'pointer' }}>
                          Block
                        </button>
                      </div>
                    )}
                  </div>
                 );
              })}

              {/* AVAILABLE TO ADD */}
              <div style={{ padding: '24px 16px 8px 16px', fontSize: '0.75rem', fontWeight: 'bold', color: '#94a3b8', textTransform: 'uppercase', letterSpacing: '1px' }}>Add New Unit</div>
              
              <div style={{ padding: '12px 16px', display: 'flex', gap: '8px', borderBottom: '1px solid #334155' }}>
                 <input type="text" value={customMemberInput} onChange={(e) => setCustomMemberInput(e.target.value)} placeholder="Type name manually if missing..." style={{ flex: 1, padding: '8px 12px', borderRadius: '6px', border: '1px solid #475569', background: '#0f172a', color: 'white', fontSize: '0.8rem' }} />
                 <button onClick={() => { if(customMemberInput) { handleAddUserToGroup(selectedContact.id, {name: customMemberInput}); setCustomMemberInput(''); } }} style={{ background: 'var(--hub-primary)', color: 'black', fontWeight: 'bold', padding: '0 16px', borderRadius: '6px', border: 'none', cursor: 'pointer' }}>ADD</button>
              </div>

              {fleet.filter(f => !selectedContact.members.includes(f.name) && f.name.toLowerCase().includes(memberSearchText.toLowerCase())).map(member => (
                <div key={member.name} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '12px 16px', borderBottom: '1px solid #334155' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                    {member.avatar ? (
                       <img src={member.avatar} style={{width:'32px', height:'32px', borderRadius:'50%', objectFit:'cover'}} alt=""/>
                    ) : (
                       <div style={{width:'32px', height:'32px', borderRadius:'50%', background:'#444', display:'flex', justifyContent:'center', alignItems:'center', fontWeight: 'bold', color:'white'}}>{member.name[0]}</div>
                    )}
                    <span style={{color:'white', fontWeight: 600}}>{member.name}</span>
                  </div>
                  <button onClick={() => handleAddUserToGroup(selectedContact.id, member)} style={{ background: 'var(--hub-primary)', color: 'black', border: 'none', padding: '6px 12px', borderRadius: '6px', fontSize: '0.75rem', fontWeight: 'bold', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '4px' }}>
                    <span className="material-symbols-outlined" style={{ fontSize: '16px' }}>person_add</span> Add
                  </button>
                </div>
              ))}
              {fleet.filter(f => !selectedContact.members.includes(f.name) && f.name.toLowerCase().includes(memberSearchText.toLowerCase())).length === 0 && (
                <div style={{ padding: '16px', color: '#64748b', textAlign: 'center', fontSize: '0.9rem' }}>No matching units found.</div>
              )}
            </div>
          </div>
        </div>
      )}

      {viewingPhoto && (
        <div className="photo-modal-overlay" onClick={() => setViewingPhoto(null)} style={{ zIndex: 1000, display: 'flex', alignItems: 'center', justifyContent: 'center', position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, background: 'rgba(0,0,0,0.9)' }}>
           <img src={viewingPhoto} style={{ maxWidth: '95%', maxHeight: '95%', objectFit: 'contain', borderRadius: '8px' }} alt="Fullscreen" />
           <button onClick={() => setViewingPhoto(null)} style={{ position: 'absolute', top: '20px', right: '20px', background: 'none', border: 'none', color: 'white', fontSize: '2.5rem', cursor: 'pointer' }}>×</button>
        </div>
      )}
    </div>
  );
}

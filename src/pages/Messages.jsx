import { MessagesPanel } from '../components/MessagesPanel';

function MessagesPage({ user }) {
  return (
    <div className="messages-page fade-in" style={{ display: 'flex', flexDirection: 'column', height: '100%', paddingLeft: '20px' }}>
      <div style={{ padding: '0 0 24px 0' }}>
        <h1 style={{ fontSize: '2.4rem', fontWeight: 900, margin: 0, letterSpacing: '-0.03em' }}>Command Hub</h1>
        <p style={{ opacity: 0.6, margin: 0, fontWeight: 600 }}>Fleet communications & tactical intelligence</p>
      </div>
      <MessagesPanel user={user} />
    </div>
  );
}

export default MessagesPage;

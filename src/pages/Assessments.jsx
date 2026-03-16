import React, { useState } from 'react';
import { AprilAvatar } from '../components/AprilAvatar';
import { ChevronLeftIcon } from '../components/Icons';
import './Assessments.css';
import { StitchService } from '../services/stitch';

// Simple Assessments screen with two-column layout
function Assessments() {
  const [comments, setComments] = useState('');
  const [photos, setPhotos] = useState([]);
  const [permitRequired, setPermitRequired] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [loading, setLoading] = useState(false);

  const onPhotoInput = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => setPhotos((p) => [...p, ev.target.result]);
    reader.readAsDataURL(file);
  };

  const save = async () => {
    setSubmitting(true);
    const data = { comments, photos, permitRequired, timestamp: new Date().toISOString() };
    try {
      await StitchService.saveAssessment?.(data);
      // Optional: clear or show a success state
    } catch (e) {
      console.error(e);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="assessments-page">
      <header className="pg-header">
        <div className="pg-header-left">
          <button className="pg-back" onClick={() => window.history.back()}>
            <ChevronLeftIcon size={14} /> ASSESSMENTS
          </button>
          <h1 className="pg-title">Site Assessment & Diagnostics</h1>
        </div>
        <div className="pg-header-right">
          <AprilAvatar size={40} />
        </div>
      </header>

      <div className="assessments-grid">
        <section className="card assess-left">
          <h3 className="section-title">Diagnostic / Inspection Comments</h3>
          <textarea
            className="rs-input large"
            value={comments}
            onChange={(e) => setComments(e.target.value)}
            placeholder="Detail the root cause, potential damages, water quality, pipe integrity, etc..."
            rows={12}
          />
        </section>

        <section className="card assess-right">
          <h3 className="section-title">Field Inspection Photos</h3>
          <div className="photo-dropzone" onClick={() => document.getElementById('assess-photo-input').click()}>
            <input id="assess-photo-input" type="file" accept="image/*" style={{ display: 'none' }} onChange={onPhotoInput} />
            <span>Click to add photo or drag & drop</span>
          </div>
          <div className="photo-grid">
            {photos.map((src, idx) => (
              <img key={idx} src={src} className="thumb" alt={`Photo ${idx + 1}`} />
            ))}
          </div>
        </section>
      </div>

      <section className="card assess-bottom">
        <div className="permit-row">
          <span>🧾 Permit Requirements</span>
          <label className="checkbox">
            <input type="checkbox" checked={permitRequired} onChange={(e) => setPermitRequired(e.target.checked)} />
            <span> Permit is Required</span>
          </label>
        </div>
      </section>

      <button className="cta-save" onClick={save} disabled={submitting}>
        {submitting ? 'Saving...' : 'Save Assessment & Build Quote'}
      </button>
    </div>
  );
}

export default Assessments;

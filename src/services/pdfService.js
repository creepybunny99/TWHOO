import jsPDF from 'jspdf';
import html2canvas from 'html2canvas';

export const PDFService = {
  /**
   * Generates a premium PDF quote for a job
   */
  generateQuotePDF: async (job, user) => {
    // Create a hidden div for rendering the PDF content
    const element = document.createElement('div');
    element.style.position = 'absolute';
    element.style.left = '-9999px';
    element.style.width = '800px';
    element.style.padding = '40px';
    element.style.background = '#ffffff';
    element.style.color = '#0f172a';
    element.style.fontFamily = "'Inter', sans-serif";

    const items = job.quoteItems || [];
    const subtotal = items.reduce((sum, item) => sum + (parseFloat(item.price) || 0), 0);
    const tax = subtotal * (parseFloat(job.taxRate || 0) / 100);
    const total = subtotal + tax;

    element.innerHTML = `
      <div style="display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #bef264; padding-bottom: 20px; margin-bottom: 30px;">
        <div>
          <h1 style="margin: 0; font-size: 32px; font-weight: 900; letter-spacing: -1px; color: #000;">TWHOO <span style="color: #64748b;">OPS</span></h1>
          <p style="margin: 5px 0; font-size: 12px; font-weight: 800; color: #64748b; text-transform: uppercase; letter-spacing: 1px;">CFC1432448 • Plumbing Excellence</p>
        </div>
        <div style="text-align: right;">
          <h2 style="margin: 0; font-size: 18px; font-weight: 800; text-transform: uppercase; color: #1e293b;">Official Quote</h2>
          <p style="margin: 5px 0; font-size: 14px; font-weight: 700; color: #64748b;">ID: MISSION-${String(job.id || 'NEW').slice(-6).toUpperCase()}</p>
          <p style="margin: 0; font-size: 14px; font-weight: 700; color: #64748b;">Date: ${new Date().toLocaleDateString()}</p>
        </div>
      </div>

      <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 40px; margin-bottom: 40px;">
        <div>
          <h3 style="font-size: 10px; font-weight: 900; text-transform: uppercase; color: #94a3b8; margin-bottom: 10px;">Service Destination</h3>
          <p style="margin: 0; font-size: 16px; font-weight: 800; color: #1e293b;">${job.customerName}</p>
          <p style="margin: 5px 0; font-size: 14px; color: #475569; line-height: 1.4;">${job.address}</p>
          <p style="margin: 0; font-size: 14px; color: #475569;">${job.phone || ''}</p>
        </div>
        <div>
          <h3 style="font-size: 10px; font-weight: 900; text-transform: uppercase; color: #94a3b8; margin-bottom: 10px;">Officer in Charge</h3>
          <p style="margin: 0; font-size: 16px; font-weight: 800; color: #1e293b;">${user?.name || 'Authorized Tech'}</p>
          <p style="margin: 5px 0; font-size: 14px; color: #475569;">Field Operations</p>
          <p style="margin: 0; font-size: 14px; color: #475569;">Support: (407) 555-0123</p>
        </div>
      </div>

      <table style="width: 100%; border-collapse: collapse; margin-bottom: 40px;">
        <thead>
          <tr style="background: #f8fafc; border-bottom: 1px solid #e2e8f0;">
            <th style="text-align: left; padding: 12px; font-size: 10px; font-weight: 900; text-transform: uppercase; color: #64748b;">Description</th>
            <th style="text-align: right; padding: 12px; font-size: 10px; font-weight: 900; text-transform: uppercase; color: #64748b;">Amount</th>
          </tr>
        </thead>
        <tbody>
          ${items.map(item => `
            <tr style="border-bottom: 1px solid #f1f5f9;">
              <td style="padding: 15px 12px; font-size: 14px; font-weight: 700; color: #1e293b;">${item.name}</td>
              <td style="padding: 15px 12px; text-align: right; font-size: 14px; font-weight: 800; color: #1e293b;">$${parseFloat(item.price || 0).toFixed(2)}</td>
            </tr>
          `).join('')}
        </tbody>
      </table>

      <div style="display: flex; justify-content: flex-end; margin-bottom: 50px;">
        <div style="width: 250px;">
          <div style="display: flex; justify-content: space-between; margin-bottom: 10px; font-size: 14px; font-weight: 700; color: #64748b;">
            <span>Subtotal:</span>
            <span>$${subtotal.toFixed(2)}</span>
          </div>
          <div style="display: flex; justify-content: space-between; padding-top: 15px; border-top: 2px solid #000; font-size: 18px; font-weight: 900; color: #000;">
            <span>Total:</span>
            <span>$${total.toFixed(2)}</span>
          </div>
        </div>
      </div>

      <div style="background: #f8fafc; border-radius: 12px; padding: 25px; margin-bottom: 40px;">
        <h3 style="font-size: 10px; font-weight: 900; text-transform: uppercase; color: #94a3b8; margin-bottom: 10px;">Mission Terms & Conditions</h3>
        <p style="margin: 0; font-size: 12px; color: #64748b; line-height: 1.6;">${job.quoteTerms || 'All quotes valid for 30 days. Includes standard material and labor. Permits/Fees not included unless noted.'}</p>
        <p style="margin-top: 15px; font-size: 12px; font-weight: 800; color: #1e293b;">Offer Expires: ${job.quoteExpiration || 'Next 30 Days'}</p>
      </div>

      <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 40px; margin-top: 60px;">
        <div style="border-top: 1px solid #e2e8f0; padding-top: 10px;">
          <p style="margin: 0 0 5px 0; font-size: 10px; font-weight: 900; color: #94a3b8; text-transform: uppercase;">Customer Approval</p>
          <div style="height: 50px;"></div>
          <p style="margin: 0; font-size: 12px; color: #94a3b8;">Signature Date</p>
        </div>
        <div style="border-top: 1px solid #e2e8f0; padding-top: 10px;">
          <p style="margin: 0 0 5px 0; font-size: 10px; font-weight: 900; color: #94a3b8; text-transform: uppercase;">TWHOO Certification</p>
          <p style="margin: 10px 0 0 0; font-size: 14px; font-weight: 800; color: #1e293b;">Digitally Verified Authority</p>
          <p style="margin: 0; font-size: 12px; color: #94a3b8;">${user?.name || 'Authorized Tech'}</p>
        </div>
      </div>

      <div style="margin-top: 50px; text-align: center; color: #94a3b8; font-size: 10px; font-weight: 700; letter-spacing: 0.5px;">
        SYSTEM GENERATED BY TWHOO MISSION CONTROL • ENCRYPTED SYNC SECURED
      </div>
    `;

    document.body.appendChild(element);

    try {
      const canvas = await html2canvas(element, {
        scale: 2,
        useCORS: true,
        backgroundColor: '#ffffff'
      });
      
      const imgData = canvas.toDataURL('image/jpeg', 0.95);
      const pdf = new jsPDF('p', 'mm', 'a4');
      const pdfWidth = pdf.internal.pageSize.getWidth();
      const pdfHeight = (canvas.height * pdfWidth) / canvas.width;
      
      pdf.addImage(imgData, 'JPEG', 0, 0, pdfWidth, pdfHeight);
      pdf.save(`TWHOO_QUOTE_${job.customerName?.replace(/\s+/g, '_')}_${String(job.id || 'NEW').slice(-6)}.pdf`);
    } finally {
      document.body.removeChild(element);
    }
  }
};

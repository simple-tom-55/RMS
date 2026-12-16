// Two small, fictional artifacts for the offline demo. The PNG is a 2x
// rendering of the PDF plot at (54,371), size 504 x 151 points. Keeping
// that raster here makes the example identical in Node and the browser.
const plot =
  'iVBORw0KGgoAAAANSUhEUgAAA/AAAAEuCAMAAAAeKglKAAABDlBMVEXy9f9FR8IXJDv/yb////9SY4CrKTaEjJ3Q1uSiiMCLdn2dpLMgLUOsssDA'+
  'xdI0P1Xu6/XKg4+ut8l6g5S4vstfb4pCTWLl6fVufZba3uqOlaVncYM8SFwuOk+pquPL0NxzfI6HiNeen9/iyNKXnq5ZY3Ztbs/SmaXV1fFSXHBe'+
  'YMrGd4PQk57g5O/Jye1YWsiBjqXc3fN1d9LDw+tnaM16iKCkq7nCytkmMkiYmd20teZndpBtdohMVmrasbyvNkNha33r4uzYq7a3TFiQktq6u+hO'+
  'UMWHk6rfv8qOmrBZaYV0gpu0Q1Dm0t28Wma+YW2BgtXducPo2eTCbHjWpbCxPUm6VGCtLzzNjZjIfYkdiYdfAAAXnklEQVR42u2deUPaWL+Ao1eE'+
  'e8OSgWgMiFGLHbGl1A1cxlZbtXY6nW4z7/ve7/9F7tmSnCBqtzsSfJ4/5CQ5OeSX8ORsQRwHAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA'+
  'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAOD+aQp8nQxkujomT7QqmJQDrtxwkD9KKKOXJ0TE6vO5gOnE'+
  'mxUYmUOZLo7JVJcbxu4e+b7f+5nHc3eBXXEsjf+HM+GLcsvidfGGkwCA8NIO92cez90FIjwAwiM8/BweXV152o2EZNvV06dP79j9K7JMvPC9iuCh'+
  'CF8VsZb42D9Yzv49P/9Ipf6YN/yRbPxFLHm37/8VWSSf7um+ME74IIqikhO4jUYnUhuCarU6dK5vCHrLYo9mL1C5SoPGqhuZW4TYQ+Uc2MmhSAbx'+
  '5si8hk7PLTb94FqBgd9cLdbTDn1QbTYqvTHC15urraIbxouh32kUO0Ozkzjk0AndRkdJXHIbrrZZHouwu9kYRFnhI3VMIqvYMxAZVpuV5PqJEJt1'+
  'xzNHD9PIk/lY+Pn/T+Hl20yK8BXxclIvy6XZVmA16Uc31GY1i9Kslk6XO7IoV6RO/QNZtJUsx9V3UySWzetvrirwQDYh7ALrbZ3uGpN9veyOCu8v'+
  'm51a6jR7RbNYU22Sjkht6HeohcGJ2iLH4tWxRHr5tDeuSS9f6xsqQ1s3b4JTfXB1kxOmjc8vnqpqXQl/9qCEb5djjUaEtzdYfoZGT2OLtHyxPBsL'+
  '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'+
  'gg==';

// A single ASCII PDF page with built-in fonts, no metadata or external assets.
function labSheet() {
  const ink='0.09 0.14 0.23', muted='0.32 0.39 0.5', blue='0.27 0.28 0.76';
  const pale='0.95 0.96 1', red='0.67 0.16 0.21', line='0.84 0.87 0.91';
  const label=(x,y,size,text,color=ink,font='F1')=>
    `${color} rg BT /${font} ${size} Tf ${x} ${y} Td (${text}) Tj ET`;
  const strong=(x,y,size,text,color=ink)=>label(x,y,size,text,color,'F2');
  const rect=(x,y,w,h,fill)=>`${fill} rg ${x} ${y} ${w} ${h} re f`;
  const content=[
    rect(54,729,22,10,blue),
    strong(84,730,11,'ATLAS    /    LAB RECORD',blue),
    strong(505,730,11,'LAB-0321'),
    rect(54,708,504,1,line),
    strong(54,664,27,'Battery reserve endurance'),
    label(54,638,12,'Test case   ATL-T003   /   v1          Requirement   ATL-003   /   v1',muted),
    strong(54,597,14,'Test conditions'),
    label(54,574,11,'The fully charged station sampled once per minute at 20 \\260C with solar input disabled.'),
    label(54,556,11,'The minimum operating time was 14 days, equivalent to 336 hours.'),
    rect(54,371,504,151,pale),
    strong(74,491,14,'Uninterrupted sampling'),
    strong(465,491,12,'15 h short',red),
    rect(96,431,420,30,'1 0.79 0.75'),
    rect(96,431,401.25,30,blue),
    strong(107,442,12,'321 h observed','1 1 1'),
    rect(515.25,426,1.5,40,ink),
    ...[0,84,168,252,336].flatMap((h,i)=>{
      const x=96+105*i;
      return [rect(x-0.5,421,1,5,muted),label(x-[8,11,14,14,14][i],403,11,h+' h',muted)];
    }),
    strong(448,469,11,'336 h target'),
    strong(54,330,14,'Observation'),
    label(54,306,11,'The last uninterrupted sample arrived after 321 hours, or 13 days and 9 hours.'),
    label(54,288,11,'This run achieved 95.5% of the required duration.'),
    rect(54,198,504,60,'1 0.95 0.94'),
    rect(54,198,3,60,red),
    strong(71,233,12,'FAILED',red),
    label(71,214,11,'The recorded duration fell 15 hours short of the 336-hour minimum.'),
    strong(54,159,14,'Follow-up'),
    label(54,136,11,'Repeat the test with the revised sleep profile and record the new execution separately.'),
    rect(54,77,504,1,line),
    label(54,56,10,'Fictional sample data    /    Atlas    /    LAB-0321',muted),
    label(534,56,10,'1 / 1',muted),
  ].join('\n')+'\n';
  const parts=[
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Count 1 /Kids [3 0 R] >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R '+
      '/Resources << /Font << /F1 5 0 R /F2 6 0 R >> >> >>',
    `<< /Length ${content.length} >>\nstream\n${content}endstream`,
    ...['Helvetica','Helvetica-Bold'].map(face=>
      `<< /Type /Font /Subtype /Type1 /BaseFont /${face} /Encoding /WinAnsiEncoding >>`),
  ];
  let pdf='%PDF-1.4\n', xref='0000000000 65535 f\r\n';
  parts.forEach((body,i)=>{
    xref+=String(pdf.length).padStart(10,'0')+' 00000 n\r\n';
    pdf+=`${i+1} 0 obj\n${body}\nendobj\n`;
  });
  const count=parts.length+1;
  return btoa(pdf+`xref\n0 ${count}\n${xref}trailer\n<< /Size ${count} /Root 1 0 R >>\nstartxref\n${pdf.length}\n%%EOF\n`);
}

export const sampleAttachments = [
  {name:'LAB-0321-duration.png',mime:'image/png',base64:plot,
    caption:'The last sample arrived at 321 hours, 15 hours below the 336-hour minimum.'},
  {name:'LAB-0321-measurements.pdf',mime:'application/pdf',base64:labSheet(),
    caption:'Battery reserve measurements, test conditions and follow-up for LAB-0321.'},
];

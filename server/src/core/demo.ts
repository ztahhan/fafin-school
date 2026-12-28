/** التجربة على الجهاز المحلي فقط (npm run start:demo). المنصة المنشورة للعمل الفعلي مهما كان DEMO_MODE في الاستضافة */
export const isDemo = () => process.env.DEMO_MODE === 'true' && !process.env.RENDER;

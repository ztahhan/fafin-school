-- قاعدة البيانات الحقيقية "fafin" تُنشأ تلقائياً عبر POSTGRES_DB
-- قاعدة بيانات منفصلة للبيانات التجريبية
CREATE DATABASE fafin_demo OWNER fafin;
-- قاعدة بيانات منفصلة للاختبارات الآلية
CREATE DATABASE fafin_test OWNER fafin;

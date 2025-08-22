require('dotenv').config();
const express = require("express");
const nodemailer = require("nodemailer");
const cors = require("cors");
const crypto = require("crypto");
const path = require("path");
const http = require("http");
const twilio = require('twilio');
const fs = require('fs');

// Clean logging system
const logStep = (...args) => console.log('🔄', ...args);
const logSuccess = (...args) => console.log('✅', ...args);
const logError = (...args) => console.log('❌', ...args);

const app = express();
const PORT = process.env.PORT || 5000;
const server = http.createServer(app);

// CORS configuration
app.use(cors({
  origin: [
    'https://foodles.shop', 
    'https://www.foodles.shop',
    'http://localhost:3000',
    'http://localhost:3001'
  ],
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS']
}));

app.use(express.json());

// Email configuration
const contactEmail = nodemailer.createTransport({
  service: "gmail",
  auth: {
    user: process.env.EMAIL_USER,
    pass: process.env.EMAIL_PASS,
  },
  tls: { rejectUnauthorized: false }
});

contactEmail.verify((error) => {
  if (error) {
    logError('Email service failed:', error.message);
  } else {
    logSuccess('Email service initialized');
  }
});

// Twilio configuration for multiple restaurants
const twilioConfigs = {
  '1': { accountSid: process.env.TWILIO_ACCOUNT_SID_1, authToken: process.env.TWILIO_AUTH_TOKEN_1, phoneNumber: process.env.TWILIO_PHONE_NUMBER_1 },
  '2': { accountSid: process.env.TWILIO_ACCOUNT_SID_2, authToken: process.env.TWILIO_AUTH_TOKEN_2, phoneNumber: process.env.TWILIO_PHONE_NUMBER_2 },
  '3': { accountSid: process.env.TWILIO_ACCOUNT_SID_3, authToken: process.env.TWILIO_AUTH_TOKEN_3, phoneNumber: process.env.TWILIO_PHONE_NUMBER_3 },
  '4': { accountSid: process.env.TWILIO_ACCOUNT_SID_4, authToken: process.env.TWILIO_AUTH_TOKEN_4, phoneNumber: process.env.TWILIO_PHONE_NUMBER_4 },
  '5': { accountSid: process.env.TWILIO_ACCOUNT_SID_5, authToken: process.env.TWILIO_AUTH_TOKEN_5, phoneNumber: process.env.TWILIO_PHONE_NUMBER_5 }
};

const twilioClients = {};
Object.entries(twilioConfigs).forEach(([restaurantId, config]) => {
  if (config.accountSid && config.authToken) {
    twilioClients[restaurantId] = {
      client: twilio(config.accountSid, config.authToken),
      phone: config.phoneNumber
    };
    logSuccess(`Twilio initialized for Restaurant ${restaurantId}`);
  }
});

// Restaurant vendor mapping
const restaurantVendorMap = {
  '1': { name: 'BABAJI_FOOD-POINT', email: 'babajifoodpoint@gmail.com' },
  '2': { name: 'HIMALAYAN_CAFE', email: 'himalayancafe@gmail.com' },
  '3': { name: 'SONU_FOOD-POINT', email: 'sonufoodpoint@gmail.com' },
  '4': { name: 'JEEVA_FOOD-POINT', email: 'jeevafoodpoint@gmail.com' },
  '5': { name: 'PIZZA-BITE', email: 'pizzabite@gmail.com' }
};

// Order storage
global.orders = new Map();
global.emailStatus = {};

// Helper functions
const formatPhoneNumber = (phone) => {
  const cleaned = phone.replace(/^\+?(91)?/, '').replace(/\D/g, '');
  return cleaned ? `+91${cleaned}` : '';
};

const isValidEmail = (email) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);

// Email template function
const createEmailTemplate = (orderDetails, orderId, isVendor = false) => {
  const remainingAmount = orderDetails.grandTotal - 20; // ₹20 paid, rest remaining
  
  if (isVendor) {
    return `
    <div style="background-color: #000000; color: #ffffff; font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px;">
      <div style="background-color: #111111; border-left: 4px solid #FFD700; padding: 20px; margin-bottom: 20px;">
        <h1 style="color: #FFD700; margin: 0; font-size: 24px;">NEW ORDER RECEIVED</h1>
        <p style="color: #888888; margin: 5px 0;">Order ID: #${orderId}</p>
      </div>

      <div style="background-color: #111111; padding: 20px;">
        <h2 style="color: #FFD700; font-size: 18px;">ORDER ITEMS</h2>
        <table style="width: 100%; border-collapse: collapse; margin-bottom: 20px;">
          ${orderDetails.items.map(item => `
            <tr style="border-bottom: 1px solid #333;">
              <td style="padding: 8px; color: white;">${item.name}</td>
              <td style="padding: 8px; text-align: center; color: white;">${item.quantity}</td>
            </tr>
          `).join('')}
        </table>
        
        <div style="background-color: #FFD700; color: black; padding: 15px; text-align: center; font-weight: bold; font-size: 18px;">
          COLLECT: ₹${remainingAmount.toFixed(2)} ON DELIVERY
        </div>
        
        <div style="background-color: #1A1A1A; padding: 15px; margin-top: 20px;">
          <h3 style="color: #FFD700;">DELIVERY ADDRESS</h3>
          <p style="color: white;">${orderDetails.deliveryAddress}</p>
        </div>
        
        <div style="background-color: #1A1A1A; padding: 15px; margin-top: 10px;">
          <h3 style="color: #FFD700;">CUSTOMER CONTACT</h3>
          <p style="color: white;">Phone: ${orderDetails.customerPhone}</p>
        </div>
      </div>
    </div>`;
  } else {
    return `
    <div style="background-color: #000000; color: #ffffff; font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px;">
      <div style="background-color: #111111; border-left: 4px solid #FFD700; padding: 20px; margin-bottom: 20px;">
        <h1 style="color: #FFD700; margin: 0; font-size: 24px;">ORDER CONFIRMED</h1>
        <p style="color: #888888; margin: 5px 0;">Order ID: #${orderId}</p>
      </div>

      <div style="background-color: #111111; padding: 20px;">
        <h2 style="color: #FFD700; font-size: 18px;">ORDER DETAILS</h2>
        <table style="width: 100%; border-collapse: collapse; margin-bottom: 20px;">
          ${orderDetails.items.map(item => `
            <tr style="border-bottom: 1px solid #333;">
              <td style="padding: 8px; color: white;">${item.name}</td>
              <td style="padding: 8px; text-align: center; color: white;">${item.quantity}</td>
              <td style="padding: 8px; text-align: right; color: white;">₹${(item.price * item.quantity).toFixed(2)}</td>
            </tr>
          `).join('')}
          <tr style="background-color: #333;">
            <td colspan="2" style="padding: 10px; color: white; font-weight: bold;">Total</td>
            <td style="padding: 10px; text-align: right; color: white; font-weight: bold;">₹${orderDetails.grandTotal.toFixed(2)}</td>
          </tr>
        </table>
        
        <div style="margin-top: 20px;">
          <div style="background-color: #4ADE80; color: black; padding: 10px; margin-bottom: 5px;">
            <strong>Advance Payment (Paid): ₹20.00</strong>
          </div>
          <div style="background-color: #FFD700; color: black; padding: 10px;">
            <strong>Pay on Delivery: ₹${remainingAmount.toFixed(2)}</strong>
          </div>
        </div>
        
        <div style="background-color: #1A1A1A; padding: 15px; margin-top: 20px;">
          <h3 style="color: #FFD700;">DELIVERY ADDRESS</h3>
          <p style="color: white;">${orderDetails.deliveryAddress}</p>
        </div>
      </div>
      
      <div style="text-align: center; padding: 20px; background-color: #111111;">
        <p style="color: #888888;">Thank you for ordering with Foodles!</p>
      </div>
    </div>`;
  }
};

// Send email function
const sendEmail = async (to, subject, template, orderId) => {
  try {
    if (!isValidEmail(to)) {
      throw new Error(`Invalid email: ${to}`);
    }

    const mailOptions = {
      from: process.env.EMAIL_USER,
      to: to,
      subject: subject,
      html: template
    };

    await contactEmail.sendMail(mailOptions);
    return true;
  } catch (error) {
    logError(`Email failed to ${to}:`, error.message);
    return false;
  }
};

// Trigger missed call function
const triggerMissedCall = async (vendorPhone, restaurantId) => {
  try {
    const twilioConfig = twilioClients[restaurantId];
    if (!twilioConfig?.client) {
      throw new Error(`No Twilio config for restaurant ${restaurantId}`);
    }

    const formattedPhone = formatPhoneNumber(vendorPhone);
    
    const call = await twilioConfig.client.calls.create({
      url: 'http://twimlets.com/reject',
      from: twilioConfig.phone,
      to: formattedPhone,
      timeout: 30
    });
    
    return true;
  } catch (error) {
    logError(`Missed call failed to ${vendorPhone}:`, error.message);
    return false;
  }
};

// ===== API ENDPOINTS =====

// Health check
app.get('/health', (req, res) => {
  res.json({ status: 'OK', timestamp: new Date() });
});

// Create order endpoint
app.post('/create-order', async (req, res) => {
  try {
    const { orderDetails, userDetails, vendorEmail, vendorPhone, restaurantId, restaurantName } = req.body;
    
    logStep('Creating new order...');
    
    // Generate order ID
    const orderId = `FOODLES_${Date.now()}_${Math.random().toString(36).substr(2, 6).toUpperCase()}`;
    
    // Store order data
    const orderData = {
      orderId,
      orderDetails,
      userDetails,
      vendorEmail,
      vendorPhone,
      restaurantId,
      restaurantName,
      paymentStatus: 'partial',
      advancePayment: 20,
      remainingPayment: orderDetails.grandTotal - 20,
      createdAt: new Date().toISOString(),
      status: 'confirmed'
    };
    
    global.orders.set(orderId, orderData);
    
    logSuccess(`Order created: ${orderId}`);
    
    res.json({
      success: true,
      orderId,
      message: 'Order created successfully'
    });

  } catch (error) {
    logError('Order creation failed:', error.message);
    res.status(500).json({
      success: false,
      error: error.message
    });
  }
});

// Verify payment and trigger notifications
app.post('/verify-payment', async (req, res) => {
  try {
    const { orderId, paymentStatus, customerName, customerEmail, vendorEmail, vendorPhone, restaurantId, restaurantName, orderDetails } = req.body;
    
    logStep(`Processing payment verification for order: ${orderId}`);
    
    // Get order data
    let orderData = global.orders?.get(orderId);
    if (!orderData && orderDetails) {
      // Create order data from request if not found
      orderData = {
        orderId,
        orderDetails: JSON.parse(orderDetails),
        userDetails: { fullName: customerName, email: customerEmail },
        vendorEmail,
        vendorPhone,
        restaurantId,
        restaurantName,
        paymentStatus: 'paid',
        remainingPayment: JSON.parse(orderDetails).grandTotal - 20
      };
    }

    if (!orderData) {
      throw new Error('Order not found');
    }

    // Update payment status
    orderData.paymentStatus = 'paid';
    orderData.paidAt = new Date().toISOString();
    
    logStep('Initiating email notifications...');
    
    // Send customer email
    logStep(`Sending confirmation email to customer: ${orderData.userDetails.email}`);
    const customerTemplate = createEmailTemplate(orderData.orderDetails, orderId, false);
    const customerEmailSent = await sendEmail(
      orderData.userDetails.email,
      `Order Confirmed: #${orderId} - Foodles`,
      customerTemplate,
      orderId
    );
    
    if (customerEmailSent) {
      logSuccess(`Customer email sent to: ${orderData.userDetails.email}`);
    }

    // Send vendor email
    const vendorEmailAddr = orderData.vendorEmail || restaurantVendorMap[orderData.restaurantId]?.email;
    if (vendorEmailAddr) {
      logStep(`Sending order notification to vendor: ${vendorEmailAddr}`);
      const vendorTemplate = createEmailTemplate(orderData.orderDetails, orderId, true);
      const vendorEmailSent = await sendEmail(
        vendorEmailAddr,
        `New Order: #${orderId} - Action Required`,
        vendorTemplate,
        orderId
      );
      
      if (vendorEmailSent) {
        logSuccess(`Vendor email sent to: ${vendorEmailAddr}`);
      }
    }

    // Send admin email
    const adminEmail = 'admin@foodles.com';
    logStep(`Sending admin notification to: ${adminEmail}`);
    const adminTemplate = createEmailTemplate(orderData.orderDetails, orderId, true);
    const adminEmailSent = await sendEmail(
      adminEmail,
      `New Order Alert: #${orderId}`,
      adminTemplate,
      orderId
    );
    
    if (adminEmailSent) {
      logSuccess(`Admin email sent to: ${adminEmail}`);
    }

    // Trigger missed call to vendor
    if (orderData.vendorPhone) {
      logStep(`Triggering missed call to vendor: ${orderData.vendorPhone}`);
      const callSuccess = await triggerMissedCall(orderData.vendorPhone, orderData.restaurantId);
      
      if (callSuccess) {
        logSuccess(`Missed call triggered to: ${orderData.vendorPhone}`);
      }
    }

    logSuccess(`Order processing completed for: ${orderId}`);

    res.json({
      success: true,
      verified: true,
      orderDetails: orderData,
      message: 'Payment verified and notifications sent'
    });

  } catch (error) {
    logError('Payment verification failed:', error.message);
    res.status(500).json({
      success: false,
      error: error.message
    });
  }
});

// Restaurant status endpoints
app.get('/api/restaurants/status/:restaurantId', (req, res) => {
  const { restaurantId } = req.params;
  const statusKey = `RESTAURANT_${restaurantId}_STATUS`;
  const isOpen = process.env[statusKey] === '1';
  
  res.json({
    isOpen,
    message: isOpen ? 'Open' : 'Temporarily Closed',
    restaurantId
  });
});

app.get('/api/restaurants/status', (req, res) => {
  const ids = req.query.ids?.split(',') || ['1', '2', '3', '4', '5'];
  const statuses = {};
  
  ids.forEach(id => {
    const statusKey = `RESTAURANT_${id}_STATUS`;
    statuses[id] = {
      isOpen: process.env[statusKey] === '1',
      message: process.env[statusKey] === '1' ? 'Open' : 'Temporarily Closed'
    };
  });
  
  res.json({ statuses });
});

// Feature flags endpoint
app.get('/api/feature-flags', (req, res) => {
  res.json({
    preReserveEnabled: process.env.REACT_APP_PRE_RESERVE_ENABLED !== '0',
    paymentGateway: 'cashfree'
  });
});

// Users endpoint
app.get('/api/users/get', (req, res) => {
  res.json({ users: [], message: 'Users endpoint ready' });
});

// Start server
server.listen(PORT, () => {
  logSuccess(`Server running on port ${PORT}`);
  logSuccess('Payment workflow ready');
  logSuccess('Email notifications configured');
  logSuccess('Twilio missed calls configured');
});

module.exports = { server };

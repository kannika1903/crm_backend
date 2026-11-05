import type { RequestHandler } from 'express';
import * as service from './learning.service.js';

export const updateStudentProgress: RequestHandler = async(req,res)=>{
    res.json(await service.updateStudentProgress({user:req.user,params:req.params,body:req.body}));
};

export const markNotification: RequestHandler = async(req,res)=>{res.json(await service.markNotification({user:req.user,body:req.body}));};
export const replyToMessage: RequestHandler = async(req,res)=>{res.status(201).json(await service.replyToMessage({user:req.user,params:req.params,body:req.body}));};
export const clearReplyNotifications: RequestHandler = async(req,res)=>{res.json(await service.clearReplyNotifications({user:req.user,params:req.params}));};
export const messageList: RequestHandler = async(req,res)=>{res.json(await service.messageList({user:req.user}));};

export const messageNotifications: RequestHandler = async (req,res) => {
    res.json(await service.messageNotifications({user:req.user}));
};
export const acknowledgeMessage: RequestHandler = async (req,res) => {
    res.json(await service.acknowledgeMessage({user:req.user,params:req.params}));
};
export const getMessage: RequestHandler = async (req,res) => {
    res.json(await service.getMessage({user:req.user,params:req.params}));
};

export const downloadMessageFile: RequestHandler = async (req, res) => {
    const file = await service.downloadMessageFile({user:req.user,params:req.params});
    res.attachment(file.name).type('application/octet-stream').set('X-Content-Type-Options','nosniff').send(file.content);
};

export const sendMessage: RequestHandler = async (req, res) => {
    res.status(201).json(await service.sendMessage({ user: req.user, body: req.body }));
};
export const readMessage: RequestHandler = async (req, res) => {
    res.json(await service.readMessage({ user: req.user, params: req.params }));
};

export const getWorkspace: RequestHandler = async (req, res) => {
    res.status(200).json(await service.getWorkspace({ user: req.user, body: req.body, params: req.params }));
};
export const assignTrainer: RequestHandler = async (req, res) => {
    res.status(200).json(await service.assignTrainer({ user: req.user, body: req.body, params: req.params }));
};
export const createTask: RequestHandler = async (req, res) => {
    res.status(201).json(await service.createTask({ user: req.user, body: req.body, params: req.params }));
};
export const getTask: RequestHandler = async (req, res) => {
    res.status(200).json(await service.getTask({ user: req.user, body: req.body, params: req.params }));
};
export const startTask: RequestHandler = async (req, res) => {
    res.status(200).json(await service.startTask({ user: req.user, body: req.body, params: req.params }));
};
export const submitTask: RequestHandler = async (req, res) => {
    res.status(201).json(await service.submitTask({ user: req.user, body: req.body, params: req.params }));
};
export const reviewTask: RequestHandler = async (req, res) => {
    res.status(200).json(await service.reviewTask({ user: req.user, body: req.body, params: req.params }));
};
export const cancelTask: RequestHandler = async (req, res) => {
    res.status(200).json(await service.cancelTask({ user: req.user, body: req.body, params: req.params }));
};
export const downloadFile: RequestHandler = async (req, res) => {
    const file = await service.downloadFile({ user: req.user, body: req.body, params: req.params });
    res.attachment(file.name).type('application/octet-stream').set('X-Content-Type-Options', 'nosniff').send(file.content);
};

export const downloadTaskFile: RequestHandler = async (req, res) => {
    const file = await service.downloadTaskFile({ user: req.user, params: req.params });
    res.attachment(file.name).type('application/octet-stream').set('X-Content-Type-Options', 'nosniff').send(file.content);
};
